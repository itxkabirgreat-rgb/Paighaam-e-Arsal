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
