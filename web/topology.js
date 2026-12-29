'use strict';
// One undirected weight doubles as a simulated delay in the algorithm arena.
const Topology=(()=>{
 const edge=(a,b,w,on=true)=>({a,b,delay:w,cost:w,on});
 const node=(id,type,x,y,tint)=>({id,type,x,y,tint,on:true,name:type});
 function sample(name='mesh'){
   const points=name==='mesh'?
    [['Laptop',11,50,0],['Phone',31,19,1],['Tablet',31,81,2],['Router',50,50,3],['Desktop',69,19,5],['Phone',69,81,1],['Laptop',89,50,4]]:
    name==='relay'?[['Laptop',14,62,0],['Phone',50,23,1],['Phone',86,62,4]]:
    [['Laptop',19,50,0],['Phone',81,50,4]];
   const nodes=points.map((p,i)=>node(String.fromCharCode(65+i),...p));
   const links=name==='mesh'?['AB2','BE3','EG2','AC4','CF3','FG4','AD6','BD4','CD3','DE4','DF2','DG5']:
    name==='relay'?['AB2','BC3','AC8']:[];
   return {nodes,edges:links.map(([a,b,n])=>edge(a,b,+n)),start:'A',end:nodes.at(-1).id,scenario:name};
 }
 function available(g){
   for(const id of 'ABCDEFGHIJKLMNOP')if(!g.nodes.some(n=>n.id===id))return id;
 }
 function place(g,peer,aspect){
   const from=g.nodes.find(n=>n.id===peer);
   let best=-Infinity,bx=50,by=50;
   const distance=(x,y,n)=>Math.hypot((x-n.x)*aspect,y-n.y);
   for(let y=12;y<=88;y+=4)for(let x=10;x<=90;x+=4){
     const space=Math.min(...g.nodes.map(n=>distance(x,y,n)));
     let score=Math.min(space,36)-.11*(from?distance(x,y,from):0);
     for(const e of g.edges){
      const a=g.nodes.find(n=>n.id===e.a),b=g.nodes.find(n=>n.id===e.b);
      const t=Math.max(0,Math.min(1,((x-a.x)*(b.x-a.x)*aspect**2+(y-a.y)*(b.y-a.y))/(distance(a.x,a.y,b)**2||1)));
      const gap=distance(x,y,{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
      if(gap<10)score-=(10-gap)*.65;
     }
     if(score>best){best=score;bx=x;by=y}
   }
   return [bx,by];
 }
 function join(g,a,b,w){
   if(![a,b].every(id=>g.nodes.some(n=>n.id===id)))throw Error('Choose two existing devices.');
   if(a===b)throw Error('Select two different devices.');
   if(!Number.isInteger(w)||w<1||w>999)throw Error('Enter a whole number from 1 to 999.');
   if(g.edges.some(e=>[e.a,e.b].includes(a)&&[e.a,e.b].includes(b)))throw Error('This link exists. Select its weight to edit it.');
   g.edges.push(edge(a,b,w));
 }
 function add(g,type,name,peer,weight,aspect=1.4){
   const id=available(g);
   if(!id)throw Error('Up to 16 devices fit in this simulator.');
   const p=node(id,type,...place(g,peer,aspect),(g.nodes.length+6)%7);
   p.name=name.trim().slice(0,22)||type;
   if(peer)join({...g,nodes:[...g.nodes,p]},id,peer,weight);
   g.nodes.push(p);return id;
 }
 function remove(g,n){
   if([g.start,g.end].includes(n))throw Error('Change the route endpoints before removing this device.');
   g.nodes=g.nodes.filter(v=>v.id!==n);
   g.edges=g.edges.filter(e=>e.a!==n&&e.b!==n);
 }
 // Find a gentle quadratic arc when a straight segment would run through
 // another device. The renderer and moving packet share this exact geometry.
 function curve(a,b,points,unit,width,height){
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
    let best,low=Infinity;
    const others=Object.values(points).filter(p=>p!==a&&p!==b);
    for(const scale of [0,.38,-.38,.7,-.7,.95,-.95,1.3,-1.3,1.68,-1.68]){
      const k=scale*unit,ox=-k*dy/len,oy=k*dx/len;
      const at=t=>({x:a.x+t*dx+4*t*(1-t)*ox,y:a.y+t*dy+4*t*(1-t)*oy});
      let score=Math.abs(scale);
      for(let i=1;i<24;i++){
        const p=at(i/24);
        if(p.y<12||p.x<13||p.y>height-12||p.x>width-13)score+=6;
        for(const n of others){
          const nx=(n.x-p.x)/(.54*unit),ny=(n.y-unit*.07-p.y)/(.68*unit);
          score+=Math.max(0,1-nx*nx-ny*ny)*18;
        }
      }
      if(score<low){
        low=score;
        best={x:a.x+dx/2+ox*2,y:a.y+dy/2+oy*2,at};
      }
      if(low===0)break;
    }
    return best;
 }
 return {sample,place,available,join,add,remove,curve};
})();
if(typeof module!=='undefined')module.exports=Topology;
