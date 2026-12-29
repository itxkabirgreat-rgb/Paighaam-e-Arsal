'use strict';
const assert = require('node:assert/strict');
const E = require('../web/engine.js');
const T = require('../web/topology.js');
const X = require('../web/experiments.js');

const mesh = T.sample();
const original = JSON.stringify(mesh);
const {frames,result} = X.walk(mesh);
assert.equal(frames.map(v=>v.node).join(''),'ABCEDFG');
assert.equal(frames[0].dist.G, Infinity);
assert.equal(frames[0].dist.B,2);
assert.equal(frames.at(-1).dist.G,7);
assert.deepEqual(frames.at(-1).path,result.path);
assert.equal(result.path.join(''),'ABEG');
const back = X.alternative(mesh,result);
assert.equal(back.delay,11);
assert.equal(back.path.join(''),'ADG');
const race = X.legs(mesh,result);
assert.equal(X.locate(race,1).t,.5);
assert.equal(X.locate(race,2).from,'B');
assert.equal(X.locate(race,3.5).t,.5);
assert.equal(X.locate(race,7).t,1);
assert.equal(X.locate(race,11).t,1);
const practice = X.drill(mesh,result);
assert.equal(practice.fault,'B');
assert.equal(practice.disrupted.nodes[1].on,false);
assert.equal(practice.backup.delay,11);
assert.equal(X.drill(mesh,result,'B-E').backup.delay,11);
assert.equal(JSON.stringify(mesh),original);

const pair = T.sample('two');
assert.equal(X.drill(pair,X.walk(pair).result),null);
T.join(pair,'A','B',999);
assert.equal(X.drill(pair,X.walk(pair).result).backup.delay,null);
assert.equal(X.alternative(pair,X.walk(pair).result),null);
const triangle = T.sample('relay');
triangle.edges[2].delay = 5;
const winner = X.walk(triangle).result;
assert.equal(X.alternative(triangle,winner).delay,5);
triangle.nodes[0].on=false;
assert.equal(X.walk(triangle).frames.length,0);

// Check both algorithms against all simple routes on seeded small graphs.
// This exhaustive reference is used only for tests and never in the UI.
function enumerate(g) {
  const adj = E.near(g), paths = [];
  function search(u,path,delay) {
    if(u===g.end){paths.push({path,delay});return}
    for(const [v,edge] of adj[u]||[]){
      if(!path.includes(v))search(v,[...path,v],delay+edge.delay);
    }
  }
  search(g.start,[g.start],0);
  return paths.sort((a,b)=>a.delay-b.delay);
}
let seed=17;
const rand=()=> (seed=seed*16807%2147483647)/2147483647;
for(let n=0;n<200;n++){
  const g=T.sample();
  g.nodes.forEach(p=>{p.on=rand()>.12});
  for(const e of g.edges){
    e.on=rand()>.21;
    e.delay=1+Math.floor(rand()*5);
  }
  if(n%2)[g.start,g.end]=[g.end,g.start];
  const all=enumerate(g),walk=X.walk(g);
  let previous=-1;
  for(const f of walk.frames){
    assert.ok(f.dist[f.node]>=previous);
    previous=f.dist[f.node];
    assert.equal(f.path.at(-1),f.node);
    assert.equal(f.path[0],g.start);
    assert.equal(X.legs(g,f).reduce((sum,h)=>sum+h.duration,0),f.dist[f.node]);
  }
  if(all.length)assert.equal(walk.frames.at(-1).node,g.end);
  for(const bf of [false,true]){
    const primary=E.shortest(E.near(g),g.start,g.end,bf);
    assert.equal(primary.delay,all[0]?.delay??null);
    const alt=X.alternative(g,primary,bf);
    assert.equal(alt?.delay,all[1]?.delay);
    if(alt)assert.notDeepEqual(alt.path,primary.path);
    const drill=X.drill(g,primary,null,bf);
    for(const fault of drill?.targets||[]){
      const untouched=JSON.stringify(g);
      const drillResult=X.drill(g,primary,fault,bf);
      const possible=all.filter(p=>!p.path.includes(fault)&&!X.links(p.path).includes(fault));
      assert.equal(drillResult.backup.delay,possible[0]?.delay??null);
      assert.equal(JSON.stringify(g),untouched);
    }
  }
}
console.log('Verified walkthrough, race, outage and recovery on 200 networks.');
