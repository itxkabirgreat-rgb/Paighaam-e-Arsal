import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from '../relay/server.mjs';

const server=createServer();
server.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
const room='0'.repeat(64),a='0a00a001',b='0b00b001',opaque='Y'.repeat(64);
const msg={id:'abcd'.repeat(4),target:b,kind:'msg',box:opaque};
const profile=opaque;
async function sync(me,send=[],r=room,status=200){
  const answer=await fetch(base+'/v1/sync',{method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify({me,room:r,profile,send})});
  assert.equal(answer.status,status);
  return answer.json();
}
const realNow=Date.now;
let now=realNow();
try{
  Date.now=()=>now;
  await sync(a,[{...msg,box:'hello'}],room,400);
  await sync(a,[{...msg,target:a}],room,400);
  await sync(a,Array(13).fill(msg),room,400);
  await sync(a,[msg]);
  await sync(a,[msg]);
  assert.deepEqual((await sync(b,[],'1'.repeat(64))).incoming,[]);
  const pending=await sync(b);
  assert.equal(pending.incoming.length,1);
  assert.equal(pending.peers[0].device,a);
  await sync(b,[{...msg,kind:'ack',target:a}]);
  assert.equal((await sync(b)).incoming.length,0);
  assert.equal((await sync(a)).incoming[0].kind,'ack');
  now+=41000;
  const absent=await sync(a);
  assert.equal(absent.peers.length,0);
  assert.equal(absent.incoming.length,1);
  now+=50000;
  assert.equal((await sync(a)).incoming.length,0);
  console.log('PASS · relay isolation, validation, retry, acknowledgement and expiry');
}finally{
  Date.now=realNow;
  server.close();
  server.closeAllConnections();
}
