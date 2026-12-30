// Node 24. Use a private loopback port behind a TLS reverse proxy.
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './worker.mjs';
export function createServer(path=':memory:'){
  const db=new DatabaseSync(path);
  if(!db.prepare("SELECT name FROM sqlite_master WHERE name='presence'").get())
    db.exec(readFileSync(new URL('./drizzle/0000_room.sql',import.meta.url),'utf8'));
  const DB={
    prepare:query=>({bind:(...a)=>({first:()=>db.prepare(query).get(...a),all:()=>db.prepare(query).all(...a)})}),
    batch(ops){
      db.exec('BEGIN');
      try{
        const result=ops.map(q=>({results:q.all()}));
        db.exec('COMMIT');return result;
      }catch(e){db.exec('ROLLBACK');throw e}
    }
  };
  const server=http.createServer(async(req,res)=>{
    try{
      const headers=new Headers({'content-type':req.headers['content-type']||'','CF-Connecting-IP':req.socket.remoteAddress});
      const init={method:req.method,headers};
      if(req.method==='POST'){init.body=req;init.duplex='half'}
      const r=await worker.fetch(new Request('http://127.0.0.1'+req.url,init),{DB});
      res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
    }catch{res.writeHead(500);res.end()}
  });
  server.on('close',()=>db.close());
  return server;
}
if(import.meta.main)createServer(process.env.RELAY_DB||':memory:').listen(Number(process.env.PORT||8787),'127.0.0.1',()=>console.log('Relay listening on loopback'));
