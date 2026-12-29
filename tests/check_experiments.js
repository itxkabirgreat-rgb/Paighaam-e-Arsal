'use strict';
const assert = require('node:assert/strict');
const E = require('../web/engine.js');
const T = require('../web/topology.js');
const X = require('../web/experiments.js');

const mesh = T.sample();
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

const pair = T.sample('two');
T.join(pair,'A','B',999);
assert.equal(X.alternative(pair,X.walk(pair).result),null);
const triangle = T.sample('relay');
triangle.edges[2].delay = 5;
const winner = X.walk(triangle).result;
assert.equal(X.alternative(triangle,winner).delay,5);
triangle.nodes[0].on=false;
assert.equal(X.walk(triangle).frames.length,0);
