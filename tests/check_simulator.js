'use strict';
const assert = require('node:assert/strict');
const T = require('../web/topology.js');
const E = require('../web/engine.js');
const route = (g, bf = false) => E.shortest(E.near(g), g.start, g.end, bf);

function expectRoute(g, path, weight) {
  for (const bf of [false, true]) {
    const result = route(g, bf);
    assert.equal(result.delay, weight);
    assert.equal(result.path.join(''), path);
  }
}

const g = T.sample();
assert.equal(g.nodes.length, 7);
assert.equal(g.edges.length, 12);
expectRoute(g, 'ABEG', 7);
assert.equal(T.add(g, 'Phone', '', 'A', 1, 1.5), 'H');
T.join(g, 'H', 'G', 2);
expectRoute(g, 'AHG', 3);
g.nodes.at(-1).on = false;
expectRoute(g, 'ABEG', 7);
g.nodes.at(-1).on = true;
g.edges.at(-1).on = false;
expectRoute(g, 'ABEG', 7);
T.remove(g, 'H');
assert.deepEqual(g, T.sample());
assert.throws(() => T.remove(g, 'G'));
assert.throws(() => T.join(g, 'B', 'A', 7));
assert.throws(() => T.join(g, 'A', 'A', 1));
assert.throws(() => T.join(g, 'A', 'X', 1));
for (const w of [0, -1, 1000, 1.5, NaN, '1']) {
  assert.throws(() => T.join(g, 'A', 'G', w));
  assert.throws(() => T.add(g, 'Tablet', '', 'A', w));
}
assert.deepEqual(g, T.sample());
g.edges[0].delay = 9;
assert.equal(route(g).delay, 11);
T.join(g, 'A', 'G', 1);
expectRoute(g, 'AG', 1);
const small = T.sample('relay');
expectRoute(small, 'ABC', 5);
small.nodes[1].on = false;
expectRoute(small, 'AC', 8);
const empty = T.sample('two');
expectRoute(empty, '', null);
T.join(empty, 'B', 'A', 999);
expectRoute(empty, 'AB', 999);
for (let i = 2; i < 16; i++) T.add(empty, 'Phone', '', 'B', 1);
assert.equal(T.available(empty), undefined);
assert.equal(new Set(empty.nodes.map(n => n.id)).size, 16);
assert.throws(() => T.add(empty, 'Phone', '', 'B', 1));

const a = {x: 50, y: 200}, b = {x: 750, y: 200}, mid = {x: 400, y: 200};
assert.deepEqual(T.curve(a,b,{a,b},95,800,400).at(.5), mid);
const arc = T.curve(a,b,{a,b,mid},95,800,400);
assert.deepEqual(arc.at(0), a);
assert.deepEqual(arc.at(1), b);
assert.ok(Math.abs(arc.at(.5).y - mid.y) > 50);
assert.deepEqual(arc.at(.5), {x:(a.x+2*arc.x+b.x)/4, y:(a.y+2*arc.y+b.y)/4});

// Emit results for an independent cross-check against Python.
const mesh = T.sample(), costs = [];
for (let mask = 0; mask < 128; mask++) {
  mesh.nodes.forEach((n,i) => {n.on = Boolean(mask & (1 << i))});
  const d = route(mesh);
  assert.equal(route(mesh, true).delay, d.delay);
  costs.push(d.delay);
}
console.log(JSON.stringify({mesh: T.sample(), costs}));
