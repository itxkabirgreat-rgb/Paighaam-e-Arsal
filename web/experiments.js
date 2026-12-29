'use strict';
// Read-only projections of the editor graph, also exercised by the Node tests.
const Experiments = (engine => {
  const key = engine.pair;
  const shortest = (g,bf=false) => engine.shortest(engine.near(g),g.start,g.end,bf);
  const links = path => path.slice(1).map((v,i)=>key(v,path[i]));
  function disabled(g,id) {
    return {...g,
      nodes:g.nodes.map(n=>n.id===id?{...n,on:false,why:'Outage drill'}:n),
      edges:g.edges.map(e=>key(e.a,e.b)===id?{...e,on:false}:e)};
  }
  // Every different simple path omits at least one edge of the current path.
  // A shortest-path run per omitted edge suffices even for a complete graph.
  function alternative(g,primary,bf=false) {
    let best=null;
    for(const cut of links(primary.path)){
      const other=shortest(disabled(g,cut),bf);
      if(other.delay!==null && (!best || other.delay<best.delay ||
         (other.delay===best.delay && other.path.length<best.path.length)))best=other;
    }
    return best;
  }
  function walk(g) {
    const frames=[];
    const result=engine.shortest(engine.near(g),g.start,g.end,false,frame=>{
      if(frames.at(-1)?.node===g.end)return;
      const path=[frame.node];
      while(frame.parents[path[0]])path.unshift(frame.parents[path[0]]);
      frames.push({...frame,path});
    });
    return {frames,result};
  }
  function drill(g,primary,requested,bf=false){
    const targets=[...primary.path.slice(1,-1),...links(primary.path)];
    if(!targets.length)return null;
    const fault=targets.includes(requested)?requested:targets[0];
    const disrupted=disabled(g,fault);
    const backup=shortest(disrupted,bf);
    return {targets,fault,disrupted,backup};
  }
  function legs(g,route){
    const cost=new Map(g.edges.map(e=>[key(e.a,e.b),e.delay]));
    let start=0;
    return links(route.path).map((id,i)=>{
      const duration=cost.get(id);
      const part={id,from:route.path[i],to:route.path[i+1],start,duration};
      start+=duration;
      return part;
    });
  }
  function locate(parts,elapsed){
    const part=parts.find(h=>h.start+h.duration>elapsed)||parts.at(-1);
    if(!part)return null;
    return {...part,t:Math.max(0,Math.min(1,(elapsed-part.start)/part.duration))};
  }
  return {links,alternative,walk,drill,legs,locate};
})(typeof module!=='undefined'?require('./engine.js'):Engine);
if(typeof module!=='undefined')module.exports=Experiments;
