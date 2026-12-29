"use strict";
const E = require('../web/engine.js');
const assert = require('node:assert/strict');
for (const [network,delay] of [['mesh',[null,8,5,5]],['hybrid',[null,null,null,13,3,3,3,3]]]){
  delay.forEach((value,i)=>{
    const g=E.example(network);
    if(network==='mesh'){g.nodes[1].on=!!(i&2);g.nodes[2].on=!!(i&1)}
    else g.edges.forEach((e,j)=>e.on=!!(i&(4>>j)));
    const result=E.analyze(g);
    assert.equal(result.dijkstra.delay,value);
    assert.equal(result.bellman.delay,value);
  });
}
const q=[];
for(const [id,urgent,started] of [[0,false,true],[1,false],[2,true],[3,false],[4,true]])E.schedule(q,{id,urgent,started});
assert.deepEqual(q.map(m=>m.id),[0,2,4,1,3]);
const graphs=JSON.parse(require('node:fs').readFileSync(0,'utf8')||'[]');
process.stdout.write(JSON.stringify(graphs.map(E.analyze)));
