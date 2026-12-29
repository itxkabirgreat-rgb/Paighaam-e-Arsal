"use strict";
// Offline graph engine for presentations. The Python service runs these algorithms locally too.
const Engine=(()=>{
  const pair=(a,b)=>[a,b].sort().join("-");
  const near=(g)=>{
    const adj={};
    g.nodes.filter(n=>n.on).forEach(n=>adj[n.id]=[]);
    g.edges.forEach(e=>{
      if(e.on && adj[e.a] && adj[e.b]){
        adj[e.a].unshift([e.b,e]);adj[e.b].unshift([e.a,e]);
      }
    });
    return adj;
  };
  function shortest(adj,s,t,bf=false,visit=null){
    const nodes=Object.keys(adj).sort(),dist=Object.fromEntries(nodes.map(n=>[n,Infinity])),prev={};
    let steps=[],checks=0;
    if(adj[s]){
      dist[s]=0;
      if(bf){
        for(let round=1;round<nodes.length;round++){
          const old={...dist},changes=new Set();
          for(const u of nodes)for(const [v,e] of adj[u]){
            checks++;
            if(old[u]+e.delay<dist[v]){
              dist[v]=old[u]+e.delay;prev[v]=u;changes.add(v);
            }
          }
          steps.push('Round '+round+' · '+([...changes].sort().map(v=>v+' via '+prev[v]+' = '+dist[v]+' ms').join(', ')||'No estimates changed'));
          if(!changes.size)break;
        }
      }else{
        const visited=new Set();
        while(true){
          let next=null,best=Infinity;
          for(const u of nodes)if(!visited.has(u)&&dist[u]<best){next=u;best=dist[u]}
          if(next===null)break;
          visited.add(next);steps.push('Visit '+next+' at '+best+' ms');
          const improved=[];
          for(const [v,e] of adj[next]){
            checks++;
            if(best+e.delay<dist[v]){dist[v]=best+e.delay;prev[v]=next;if(visit)improved.push(v)}
          }
          if(visit)visit({node:next,settled:[...visited],dist:{...dist},parents:{...prev},improved});
        }
      }
    }
    const path=[];
    if(Number.isFinite(dist[t]))for(let u=t;u;u=prev[u])path.unshift(u);
    return {path,delay:path.length?dist[t]:null,steps,checks,distances:Object.fromEntries(nodes.map(n=>[n,Number.isFinite(dist[n])?dist[n]:null]))};
  }
  function spanning(adj,g,kruskal){
    const result={edges:[],cost:0,steps:[],checks:0};
    function add(a,b,c){
      result.edges.push([a,b]);result.cost+=c;result.steps.push('Add '+a+' – '+b+' · cost '+c);
    }
    const nodes=Object.keys(adj).sort();
    const sort=(a,b)=>a.cost-b.cost || (a.a<b.a?-1:a.a>b.a?1:a.b<b.b?-1:a.b>b.b?1:0);
    if(kruskal){
      const parent=Object.fromEntries(nodes.map(n=>[n,n]));
      const find=n=>parent[n]===n?n:(parent[n]=find(parent[n]));
      for(const {a,b,cost} of g.edges.filter(e=>e.on&&adj[e.a]&&adj[e.b]).sort(sort)){
        result.checks++;
        const u=find(a),v=find(b);
        if(u===v)result.steps.push('Skip '+a+' – '+b+' · cycle');
        else{parent[u]=v;add(a,b,cost)}
      }
    }else{
      const seen=new Set(),q=[];
      const visit=a=>{seen.add(a);for(const [b,e] of adj[a])if(!seen.has(b))q.push({a,b,cost:e.cost})};
      for(const u of [g.start,...nodes])if(adj[u]&&!seen.has(u)){
        visit(u);
        while(q.length){
          q.sort(sort);const {a,b,cost}=q.shift();
          result.checks++;
          if(!seen.has(b)){visit(b);add(a,b,cost)}
        }
      }
    }
    return result;
  }
  function health(adj){
    const disc={},low={},cut=new Set(),bridges=[],groups=[];let tick=0;
    function visit(u,p,group){
      let kids=0;
      disc[u]=low[u]=++tick;group.push(u);
      for(const [v] of adj[u]){
        if(v===p)continue;
        if(disc[v]){low[u]=Math.min(low[u],disc[v]);continue}
        kids++;visit(v,u,group);low[u]=Math.min(low[u],low[v]);
        if(p&&low[v]>=disc[u])cut.add(u);
        if(low[v]>disc[u])bridges.push([u,v].sort());
      }
      if(!p&&kids>1)cut.add(u);
    }
    for(const n of Object.keys(adj).sort())if(!disc[n]){
      const group=[];visit(n,null,group);groups.push(group.sort());
    }
    return {groups,bridges:bridges.sort(),critical:[...cut].sort()};
  }
  function analyze(g){
    const adj=near(g),out={health:health(adj)};
    for(const k of ['dijkstra','bellman','prim','kruskal']){
      const time=performance.now();
      out[k]=['prim','kruskal'].includes(k)?spanning(adj,g,k==='kruskal'):shortest(adj,g.start,g.end,k==='bellman');
      out[k].ms=+(performance.now()-time).toFixed(4);
    }
    return out;
  }
  function schedule(queue,message){
    // Stable two-priority queue. Never interrupt a transmission already underway.
    const i=queue.findIndex(m=>!m.urgent&&!m.started);
    if(message.urgent&&i>=0)queue.splice(i,0,message);else queue.push(message);
  }
  function example(type='city'){
    const p=type==='mesh'?[[13,49],[50,23],[50,73],[87,49]]:
      type==='hybrid'?[[14,38],[50,72],[86,38]]:
      [[10,51],[30,19],[30,82],[51,51],[71,20],[71,82],[91,51]];
    const lines=type==='mesh'?['AB23','BD36','AC42','CD44']:
      type==='hybrid'?['AC35','AB92','BC44']:
      ['AB24','AC62','BC34','BD23','CD42','DE34','DF61','EF22','EG35','FG32'];
    const nodes=p.map(([x,y],i)=>({id:String.fromCharCode(65+i),x,y,on:true}));
    const edges=lines.map(([a,b,d,c],i)=>({a,b,delay:+d,cost:+c,on:type!=='hybrid'||i!==0}));
    return {nodes,edges,start:'A',end:nodes.at(-1).id};
  }
  return {near,shortest,analyze,health,pair,example,schedule};
})();
if(typeof module!=='undefined')module.exports=Engine;
