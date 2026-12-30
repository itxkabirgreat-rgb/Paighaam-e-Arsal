// Opaque short-lived handoff. Only the receiver can return a valid room receipt.
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const valid=(s,re)=>typeof s==='string'&&re.test(s);
const device=s=>valid(s,/^[a-f0-9]{8}$/);
const box=(s,n)=>valid(s,/^[A-Za-z0-9+/]+={0,2}$/)&&s.length>=40&&s.length<=n;
const bad=()=>json({error:'Invalid sync request'},400);
export default {
  async fetch(req,env){
    const url=new URL(req.url);
    if(req.method==='GET' && (url.pathname==='/'||url.pathname==='/health'))
      return json({service:'Paighaam-e-Arsal',protocol:7,mode:'Encrypted room relay',status:'ready'});
    if(req.method!=='POST'||url.pathname!=='/v1/sync')return json({error:'Unknown route'},404);
    if(!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('Content-Length'))>16384)return bad();
    let body;
    try{
      const reader=req.body.getReader();
      const decode=new TextDecoder();
      let text='',size=0;
      while(true){
        const {value,done}=await reader.read();
        if(done)break;
        if((size+=value.length)>16384){await reader.cancel();return bad()}
        text+=decode.decode(value,{stream:true});
      }
      body=JSON.parse(text+decode.decode());
    }catch{return bad()}
    const {room,me,profile,send}=body||{};
    if(!valid(room,/^[a-f0-9]{64}$/)||!device(me)||!box(profile,512)||!Array.isArray(send)||send.length>12)return bad();
    for(const m of send){
      if(!device(m?.target)||m.target===me||!valid(m.id,/^[a-f0-9]{16}$/)||
        !['msg','ack'].includes(m.kind)||!box(m.box,1200))return bad();
    }
    const now=Date.now(),db=env.DB,sql=(q,...args)=>db.prepare(q).bind(...args);
    const ip=req.headers.get('CF-Connecting-IP')||'local';
    const bucket=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
      new TextEncoder().encode(ip+'/'+Math.floor(now/60000))))).slice(0,12).join('.');
    const quota=await sql('INSERT INTO quota VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',bucket,now+90000).first();
    if(quota.hits>420)return json({error:'Slow down'},429);
    const ops=[
      sql('DELETE FROM quota WHERE expires<=?',now),
      sql('DELETE FROM presence WHERE expires<=?',now),
      sql('DELETE FROM envelope WHERE expires<=?',now),
      sql('INSERT INTO presence VALUES(?,?,?,?) ON CONFLICT(room,device) DO UPDATE SET box=excluded.box,expires=excluded.expires',room,me,profile,now+40000)
    ];
    for(const m of send){
      if(m.kind==='ack')ops.push(sql("DELETE FROM envelope WHERE room=? AND sender=? AND target=? AND id=? AND kind='msg'",room,m.target,me,m.id));
      ops.push(sql('INSERT INTO envelope VALUES(?,?,?,?,?,?,?) ON CONFLICT(room,sender,target,id,kind) DO UPDATE SET box=excluded.box,expires=excluded.expires',
        room,me,m.target,m.id,m.kind,m.box,now+90000));
    }
    ops.push(sql('SELECT device,box FROM presence WHERE room=? AND device!=? AND expires>? ORDER BY expires DESC LIMIT 24',room,me,now));
    ops.push(sql("SELECT sender,id,kind,box FROM envelope WHERE room=? AND target=? AND expires>? ORDER BY kind,expires DESC LIMIT 64",room,me,now));
    const result=await db.batch(ops);
    return json({peers:result[result.length-2].results,incoming:result[result.length-1].results});
  }
};
