"use strict";
// Keep an ID and the original wire payload until the addressed device acknowledges it.
class DeskMail{
  static async open(pin,key,store=localStorage){
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('arsal7|'+pin+'|'+key.toLowerCase()));
    const room=bytesToHex(new Uint8Array(digest));
    return new DeskMail(room,key,store);
  }
  constructor(room,key,store){
    this.room=room;this.key=key;this.store=store;this.slot='paighaam.mail.'+room;
    this.me=store.getItem('paighaam.id')||randomHex(4);
    store.setItem('paighaam.id',this.me);
    this.acks=new Map();
    this.desktops=new Set();
    this.read();
  }
  read(){
    this.saved=JSON.parse(this.store.getItem(this.slot)||'{"out":[],"seen":[],"contacts":{}}');
    return this.saved;
  }
  update(fn){
    const doc=this.read();
    const result=fn(doc);
    try{this.store.setItem(this.slot,JSON.stringify(doc))}
    catch{this.read();throw Error('Storage full. Draft could not be saved.')}
    return result;
  }
  save(d){
    this.update(doc=>{
      if(doc.out.length>=60)throw Error('Drafts full. Remove an older draft.');
      if(!doc.out.some(m=>m.id===d.id))doc.out.push(d);
    });
  }
  finish(id,target,receipt){
    return this.update(doc=>{
      const i=doc.out.findIndex(m=>m.id===id&&m.dest===target);
      if(i===-1)return null;
      const [d]=doc.out.splice(i,1);
      if(receipt){
        d.receipt=receipt;
        doc.sent=[...(doc.sent||[]),d].slice(-60);
      }
      return d;
    });
  }
  remember(m){
    return this.update(doc=>{
      if(doc.seen.some(a=>a.id===m.id&&a.source===m.source))return false;
      doc.seen.push(m);doc.seen=doc.seen.slice(-256);return true;
    });
  }
  async openText(wire,id){
    if(!this.key&&!wire.startsWith('pae1.'))return wire;
    if(!this.key||!wire.startsWith('pae1.'))throw Error('Check room key');
    const raw=Uint8Array.from(atob(wire.slice(5)),c=>c.charCodeAt(0));
    const secret=await crypto.subtle.importKey('raw',Uint8Array.from(this.key.match(/../g),h=>parseInt(h,16)),'AES-GCM',false,['decrypt']);
    const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12),additionalData:new TextEncoder().encode(id)},secret,raw.slice(12));
    return new TextDecoder().decode(clear);
  }
  async seal(context,obj){
    return (await protect(JSON.stringify(obj),this.room+'|'+context,this.key)).slice(5);
  }
  async unpack(context,box){
    return JSON.parse(await this.openText('pae1.'+box,this.room+'|'+context));
  }
  async packet(target,id,kind,body){
    return {target,id,kind,box:await this.seal([this.me,target,id,kind].join('|'),body)};
  }
  async sync(name,queue,post,receive,delivered){
    if(!/^[0-9a-f]{32}$/i.test(this.key))throw Error('Enter the same 32-digit room key on each device.');
    const pending=Array.from(this.acks.entries()).slice(0,8),send=pending.map(([,v])=>v);
    for(const d of queue.slice(0,12-send.length))send.push(await this.packet(d.dest,d.id,'msg',{name,wire:d.wire}));
    const profile=await this.seal(this.me+'|profile',{name,type:'laptop'});
    const result=await post({room:this.room,me:this.me,profile,send});
    if(!Array.isArray(result.incoming)||!Array.isArray(result.peers))throw Error('Relay unavailable');
    for(const [id] of pending)this.acks.delete(id);
    const peers={};this.desktops.clear();
    const valid=v=>typeof v==='string'&&v.trim()&&v.length<=24&&!/[\x00-\x1f\x7f]/.test(v);
    for(const row of result.peers){
      try{
        if(!/^[0-9a-f]{8}$/.test(row.device)||row.device===this.me)continue;
        const info=await this.unpack(row.device+'|profile',row.box);
        if(valid(info.name)){
          peers[row.device]=info.name;
          if(info.type==="laptop")this.desktops.add(row.device);
        }
      }catch{}
    }
    for(const row of result.incoming){
      const {sender,id,kind,box}=row;
      if(!/^[0-9a-f]{8}$/.test(sender)||sender===this.me||!/^[0-9a-f]{16}$/.test(id))continue;
      let info;
      try{info=await this.unpack([sender,this.me,id,kind].join('|'),box)}catch{continue}
      if(kind==='ack'&&info.ok===true){
        const d=this.finish(id,sender,{route:[name,"Internet relay",this.saved.contacts[sender]||peers[sender]||sender],kinds:["Internet"],at:Date.now()});
        if(d)await delivered(d);
      }else if(kind==='msg'&&valid(info.name)&&typeof info.wire==='string'){
        if(await receive({id,source:sender,by:info.name,text:info.wire,route:[sender,'A'],online:true}))
          this.acks.set(sender+id,await this.packet(sender,id,'ack',{ok:true}));
      }
    }
    return peers;
  }
}
if(typeof module!=='undefined')module.exports=DeskMail;
