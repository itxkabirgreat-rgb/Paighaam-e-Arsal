"use strict";
const $ = s => document.querySelector(s);
const all = s => [...document.querySelectorAll(s)];
const icons = {
  mesh:'<circle cx="12" cy="5" r="3"/><circle cx="5" cy="18" r="3"/><circle cx="19" cy="18" r="3"/><path d="m10 8-4 7m8-7 4 7M8 18h8"/>',
  radio:'<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4m8.4 0a6 6 0 0 0 0-8.4M5 5a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14"/>',
  book:'<path d="M12 6C8 3 5 4 2 4v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-4-1-7 0-10 2v14"/>',
  expand:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  shrink:'<path d="M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5"/>',
  play:'<path d="m6 4 14 8-14 8Z" fill="currentColor"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="3.2"/>',
  reset:'<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
  hybrid:'<path d="M3 7h11l4-4m-4 4 4 4m3 6H10l-4-4m4 4-4 4"/>',
  sliders:'<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  info:'<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6m0-10v.3"/>',
  clock:'<circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/>',
  hops:'<path d="M6 8h10a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h10"/><circle cx="4" cy="8" r="2"/><path d="m15 17 3 3-3 3"/>',
  stack:'<path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  send:'<path d="m3 10 18-7-7 18-3-8Zm8 3L21 3"/>',
  terminal:'<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m6 9 3 3-3 3m6 0h5"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  trash:'<path d="M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7"/>',
  bt:'<path d="m5 6 13 11-6 5V2l6 5L5 18"/>',
  wifi:'<path d="M2 8q10-9 20 0M5 12q7-6 14 0M9 16q3-3 6 0"/><circle cx="12" cy="20" r=".8"/>',
  phone:'<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  bolt:'<path d="M13 2 4 14h7l-1 8 10-12h-8Z"/>',
  close:'<path d="m5 5 14 14M19 5 5 19"/>',
  arrow:'<path d="M3 12h18m-6-6 6 6-6 6"/>',
  mail:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="m3 7 9 7 9-7"/>'
};
const svgIcon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
const icon = name => '<i data-icon="'+name+'">'+svgIcon(name)+'</i>';
Object.assign(icons,{
 menu:'<path d="M3 5h18M3 12h18M3 19h18"/>',
 map:'<path d="M3 17 10 5l10 12M3 17h17"/><circle cx="3" cy="17" r="2"/><circle cx="10" cy="5" r="2"/><circle cx="20" cy="17" r="2"/>',
 build:'<path d="M6 8v8m12-8v8M8 6h8M8 18h8"/><rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="15" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="15" width="6" height="6" rx="1.5"/><rect x="15" y="15" width="6" height="6" rx="1.5"/>',
 chart:'<path d="M4 18V9m5 9V5m5 13v-7m5 7V3M2 21h20"/>',
 pulse:'<path d="M2 12h5l3-9 4 18 3-9h5"/>',
 power:'<path d="M12 2v9m-5-6a9 9 0 1 0 10 0"/>',
 queue:'<path d="M4 6h16M4 12h12M4 18h8"/><circle cx="19" cy="18" r="2"/>',
 undo:'<path d="M9 4 3 10l6 6M3 10h11a6 6 0 0 1 0 12"/>',
 history:'<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7m2-4v6l4 2"/>',
 check:'<path d="m4 12 5 5L20 6"/>',
 plus:'<path d="M12 4v16M4 12h16"/>',
 link:'<path d="M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2"/>',
 eye:'<path d="M2 12q10-16 20 0-10 16-20 0Z"/><circle cx="12" cy="12" r="3"/>',
 lock:'<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 4v3"/>'
});
const E=Engine, page=document.body.dataset.page, root=$("#content");
const escapes={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>escapes[c]);
const copy=o=>JSON.parse(JSON.stringify(o));
const via=path=>path.length?path.join(" → "):"No route";
const timeOf=t=>new Date(t).toTimeString().slice(0,8);
const sizeLabel=n=>n+' '+(n===1?'hop':'hops');
Object.assign(icons,{
  bookmark:'<path d="M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z"/>',
  duel:'<circle cx="4" cy="12" r="2"/><circle cx="20" cy="5" r="2"/><circle cx="20" cy="19" r="2"/><path d="M6 12c6 0 4-7 12-7M6 12c6 0 4 7 12 7"/>',
  trace:'<circle cx="5" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="11" cy="18" r="2"/><path d="M7 6h9m1 2-5 8M6 8l1 2m1 2 1 2"/>',
  prev:'<path d="M6 5v14m12-13-8 6 8 6Z" />',
  next:'<path d="M18 5v14M6 6l8 6-8 6Z"/>',
  compass:'<circle cx="12" cy="12" r="9.5"/><path d="m16.5 7.5-2.7 6.3-6.3 2.7 2.7-6.3Z"/>',
  simulator:'<path d="M5 16 5 9l7-4 7 4v7l-7 4Z"/><circle cx="5" cy="9" r="2.3" fill="var(--side)"/><circle cx="19" cy="9" r="2.3" fill="var(--side)"/><circle cx="12" cy="20" r="2.3" fill="var(--side)"/><path d="m5 9 7 4 7-4m-7 4v7"/>',
  laptop:'<rect x="4" y="4" width="16" height="13" rx="2"/><path d="M4 17 2 20h20l-2-3M10 17h4"/>',
  desktop:'<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/>',
  tablet:'<rect x="4.5" y="2" width="15" height="20" rx="2.6"/><path d="M11 19h2"/>',
  router:'<rect x="2" y="12" width="20" height="8" rx="2"/><path d="M5 12V5m14 7V5M6 16h.3m3 0h.3M16 16h2M9 6q3-3 6 0m-4 2.5q1-1 2 0"/>',
  server:'<rect x="3" y="3" width="18" height="8" rx="2"/><rect x="3" y="13" width="18" height="8" rx="2"/><path d="M6 7h.5m0 10H6M16 7h2m0 10h-2"/>',
  devices:'<rect x="2" y="4" width="14" height="12" rx="2"/><rect x="13" y="9" width="9" height="12" rx="2" fill="var(--side)"/><path d="M9 16v3H6m11-1h1"/>',
  tools:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  route:'<circle cx="5" cy="6" r="3"/><circle cx="19" cy="18" r="3"/><path d="M8 6h10a3 3 0 0 1 0 6H6a3 3 0 0 0 0 6h10"/>',
  down:'<path d="m6 9 6 6 6-6"/>',minus:'<path d="M5 12h14"/>',
  fit:'<path d="M3 9V4h6M3 15v5h6M21 9V4h-6m6 11v5h-6"/><circle cx="12" cy="12" r="3"/>',
  light:'<path d="M8 15c0-3-3-3-3-7a7 7 0 0 1 14 0c0 4-3 4-3 7ZM9 18h6m-5 3h4"/>',
  pencil:'<path d="m4 15 12-12q1-1 2 0l3 3q1 1 0 2L9 20l-6 1ZM14 5l5 5"/>',
  swap:'<path d="M3 8h17l-4-4m5 12H4l4 4"/>',
  cross:'<circle cx="12" cy="12" r="8"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/>'
});
const navGroups=[
 ['Simulate',[['index','simulator','Network simulator'],['mesh','mesh','Mesh routing'],['hybrid','radio','Hybrid relay'],['tour','play','Guided demo']]],
 ['Explore',[['builder','build','Network builder'],['algorithms','chart','Algorithm arena'],['failures','pulse','Failure lab'],['guide','book','Field guide']]],
 ['Communicate',[['field','devices','Device map'],['messages','mail','Message queue'],['live','phone','Original relay'],['activity','history','Activity & replay']]]];
const linkTo=p=>p+'.html';
const navItem=([id,ico,name])=>'<a '+(page===id?'aria-current="page"':'')+' href="'+linkTo(id)+'">'+icon(ico)+name+(id==='messages'?'<small id="qCount"></small>':'')+'</a>';
$('#side').innerHTML=`<a href="index.html" class="logo"><img alt="" src="plane.svg"><span>Paighaam-e-Arsal</span></a>
<div class="navCenter">${[['index','simulator','Simulator'],['field','devices','Device map'],['algorithms','chart','Algorithms'],['activity','pulse','Activity']].map(navItem).join('')}</div>
<div class="navEnd">
 <button id="allTools" class="cap" aria-label="All tools" aria-expanded="false" aria-controls="toolbox">${icon('tools')}<span>All tools</span>${icon('down')}</button>
 <div class="divider"></div>
 <button id="palette" title="Appearance" aria-label="Appearance" aria-expanded="false" aria-controls="appearance"><span></span>${icon('down')}</button>
 <button id="present" title="Presentation mode" aria-label="Presentation mode">${icon('expand')}</button></div>
<nav id="toolbox" hidden>${navGroups.map(([title,items])=>'<section><h3>'+title+'</h3>'+items.map(navItem).join('')+'</section>').join('')}</nav>
<div class="settings" id="appearance" hidden><div class="colors"><span>Theme</span>${['violet','blue','red','gradient'].map(c=>'<button data-theme-btn="'+c+'" aria-label="'+c+' theme" title="'+c+'"></button>').join('')}</div><label class="lite"><input type="checkbox" id="lite">Reduce motion</label></div>`;
function closePanels(){
  for(const id of ['allTools','palette']){
    const el=$('#'+id);
    $('#'+el.getAttribute('aria-controls')).hidden=true;
    el.setAttribute('aria-expanded','false');
  }
}
for(const id of ['allTools','palette']){
 const el=$('#'+id), panel=$('#'+el.getAttribute('aria-controls'));
 el.onclick=()=>{const closed=panel.hidden;closePanels();panel.hidden=!closed;el.setAttribute('aria-expanded',String(closed))};
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#toolbox,#allTools,#palette,#appearance'))closePanels()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closePanels()});
$('#present').onclick=()=>$('#screen').click();

const storeKey="paighaam.lab.3";
function loadState(){
  try{
    // file: pages have separate storage on some browsers. Carry the demo in the same tab.
    const value=location.protocol==='file:'&&window.name.startsWith(storeKey)?window.name.slice(storeKey.length):localStorage.getItem(storeKey);
    const data=JSON.parse(value);
    if(data?.v===3 && data.mesh && data.lab && data.hybrid)return data;
  }catch{}
  return {v:3,theme:"gradient",lite:matchMedia("(prefers-reduced-motion: reduce)").matches,
    mesh:E.example("mesh"),hybrid:E.example("hybrid"),lab:E.example(),undo:{mesh:[],hybrid:[],lab:[]},
    events:[],queue:[],received:[],seq:0,stats:{sent:0,delivered:0,reroutes:0,blocked:0,duplicates:0,totalDelay:0}};
}
const state=loadState();
state.queue.forEach(m=>m.started=false);
const receivedIds=new Set(state.received.map(m=>m.id));
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
const save=()=>{
  const raw=JSON.stringify(state);
  try{localStorage.setItem(storeKey,raw)}catch{}
  if(location.protocol==='file:')window.name=storeKey+raw;
  $("#qCount").textContent=state.queue.length||'';
};
function theme(c){
  state.theme=c;document.documentElement.dataset.theme=c;
  all('[data-theme-btn]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.themeBtn===c));
  save();
  window.dispatchEvent(new Event("themechange"));
}
all('[data-theme-btn]').forEach(b=>b.onclick=()=>theme(b.dataset.themeBtn));
const savedTheme = all('[data-theme-btn]').some(button => button.dataset.themeBtn === state.theme);
theme(savedTheme ? state.theme : 'gradient');
$("#lite").checked=state.lite;
$("#lite").onchange=()=>{state.lite=$("#lite").checked;document.body.classList.toggle('liteMode',state.lite);save();window.dispatchEvent(new Event("motionchange"))};
$("#lite").onchange();
function toolbar(html=''){
  $("#headTools").innerHTML=html+'<button id="screen" class="square" aria-label="Presentation mode" title="Presentation mode">'+icon("expand")+'</button>';
  $("#screen").onclick=async()=>{
    const focus=document.body.classList.toggle("focus");
    $("#present").innerHTML=icon(focus?"shrink":"expand");
    $("#screen").innerHTML=icon(focus?'shrink':'expand');
    try{if(document.fullscreenElement)await document.exitFullscreen();else if(focus)await document.documentElement.requestFullscreen()}catch{}
  }
}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement){document.body.classList.remove("focus");$("#present").innerHTML=icon("expand");$("#screen").innerHTML=icon("expand")}});
toolbar();
let toastTimer;
function toast(text){
  const t=$("#toast");clearTimeout(toastTimer);t.hidden=false;t.textContent=text;toastTimer=setTimeout(()=>t.hidden=true,3000);
}
const popup=$("#popup");
function modal(title,html){
  popup.innerHTML='<div class="between"><h2>'+esc(title)+'</h2><button class="square" id="closePopup" aria-label="Close">'+icon("close")+'</button></div>'+html;
  $("#closePopup").onclick=()=>popup.close();
  popup.showModal();
}
popup.addEventListener('close',()=>{if(!popup.open)popup.replaceChildren()});
function undoPush(key){
  const list=state.undo[key];list.push(copy(state[key]));if(list.length>24)list.shift();
}
function undo(key){if(state.undo[key].length){state[key]=state.undo[key].pop();return true}return false}
function routeFor(g){return E.shortest(E.near(g),g.start,g.end)}
function record(key,type,text,g=state[key],path=null){
  const r=g?routeFor(g):{path:[],delay:null};
  const event={key,type,text,time:Date.now(),route:path||r.path,delay:r.delay};
  // Keep a bounded history of independent graph snapshots for replay.
  if(g)event.graph=copy(g);
  state.events.unshift(event);state.events.length=Math.min(state.events.length,110);
  // Drop the oldest snapshots before the browser's storage limit is approached.
  if((g?.edges?.length>120||state.events.length>40)&&state.events.length%5===0){
    while(state.events.length>10&&JSON.stringify(state.events).length>1200000)state.events.splice(-5);
  }
  save();
}
const names={canvas:'Simulator',mesh:'Mesh',hybrid:'Hybrid',lab:'Builder',live:'Devices'};
function trail(events,max=5){
  return events.slice(0,max).map(e=>'<div class="event '+esc(e.type)+'"><time>'+timeOf(e.time)+'</time><em></em><span>'+esc(e.text)+'</span></div>').join("")||'<p class="empty">No events yet. Change a link or send a message.</p>';
}
function addMessage(key,text,urgent=false){
  if(state.queue.length>=100){toast("The queue is full. Send or cancel a waiting message.");return null}
  const m={from:state[key].start,to:state[key].end,id:'P'+String(++state.seq).padStart(3,'0'),key,text,urgent,created:Date.now()};
  E.schedule(state.queue,m);state.stats.sent++;
  record(key,'queued',m.id+' queued'+(urgent?' as SOS':'')+' · '+text);
  return m;
}
function finish(m,g,r){
  if(!r.path.length)return false;
  state.queue=state.queue.filter(o=>o.id!==m.id);
  if(receivedIds.has(m.id)){
    state.stats.duplicates++;record(m.key,'offline',m.id+' duplicate blocked by the receiver.',g);return false;
  }
  state.received.unshift({...m,path:r.path,delay:r.delay,time:Date.now()});
  receivedIds.add(m.id);
  if(state.received.length>512)receivedIds.delete(state.received.pop().id);
  state.stats.delivered++;state.stats.totalDelay+=r.delay;
  record(m.key,'ok',m.id+' delivered via '+via(r.path)+' · '+r.delay+' ms',g);return true;
}
function download(name,data,type){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
const isDesktop=location.origin==="http://127.0.0.1:8765";
let session;
async function bridge(){
  if(!isDesktop)return null;
  try{if(!session)session=(await (await fetch('/api/session',{cache:"no-store"})).json()).token;return session}catch{return null}
}
async function postAPI(endpoint,data){
  const token=await bridge();
  if(!token)throw Error("Open the local Windows app first.");
  const res=await fetch('/api/'+endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Session':token},body:JSON.stringify(data)});
  const body=await res.json();
  if(!res.ok)throw Error(body.error||'Refresh the desktop app.');
  return body;
}
