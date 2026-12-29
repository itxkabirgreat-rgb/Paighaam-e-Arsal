"use strict";
const bytesToHex=bytes=>[...bytes].map(b=>b.toString(16).padStart(2,"0")).join('');
const randomHex=n=>bytesToHex(crypto.getRandomValues(new Uint8Array(n)));
async function protect(text,id,key){
  const raw=Uint8Array.from(key.match(/../g),h=>parseInt(h,16));
  const iv=crypto.getRandomValues(new Uint8Array(12)),encoder=new TextEncoder();
  const aes=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(id),tagLength:128},aes,encoder.encode(text));
  return 'pae1.'+btoa(String.fromCharCode(...iv,...new Uint8Array(sealed)));
}
if(typeof module!=='undefined')module.exports=protect;
