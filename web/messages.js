"use strict";
const routes={...(state.canvas?{canvas:'index'}:{}),mesh:'mesh',hybrid:'hybrid',lab:'builder'};
const preference=new URLSearchParams(location.search).get('network');
let network=Object.hasOwn(routes,preference)?preference:'mesh',queueTimer;
function messageGraph(m){return {...state[m.key],start:m.from,end:m.to}}
function pathFor(m){return routeFor(messageGraph(m))}
root.innerHTML=`<div class="pair"><section class="card compose">
  <h2>${icon('send')} Compose a message</h2><p>Test a delivery on any of your diagrams. Messages stay in this browser.</p>
  <form id="compose"><label>Simulation<select id="network">${Object.keys(routes).map(k=>'<option value="'+k+'">'+names[k]+'</option>').join('')}</select></label>
  <div class="between mt" id="preview"></div>
  <label class="mt">Message<textarea id="bodyText" rows="3" required maxlength="200" placeholder="Meet at the north gate."></textarea></label>
  <div class="line mt"><button class="primary" value="normal">${icon('plus')} Add to queue</button><button class="btn negative" value="sos">${icon('bolt')} Add SOS</button></div></form></section>
  <section class="card"><div class="between"><h2>${icon('queue')} Outbox <span id="count"></span></h2><button class="textBtn" id="sample">Load example</button></div>
  <p>SOS goes first. Equal priorities keep their arrival order. Dispatch skips unreachable destinations.</p>
  <div class="scrollList" id="outbox" aria-live="polite"></div>
  <div class="line mt"><button class="primary" id="next">${icon('send')} Send next</button><button class="btn" id="all"></button></div></section></div>
  <section class="card mt"><div class="between"><h2>${icon('check')} Delivery receipts</h2><small>Newest first</small></div>
  <p>Try a duplicate to see the receiver reject a repeated message ID.</p><div id="inbox" class="scrollList"></div></section>`;
function packetRow(m,arrived){
  const path=arrived?m.path:pathFor(m).path;
  return `<div class="item packet"><div><div class="line"><b>${m.id}</b>
    ${m.urgent?'<span class="negative">SOS</span>':''}<small>${names[m.key]} · ${timeOf(arrived?m.time:m.created)}</small></div>
    <div class="msg">${esc(m.text)}</div>
    <small class="${path.length?'ok':'warn'}">${path.length?via(path):'Waiting for '+m.from+' → '+m.to}</small></div>
    ${arrived?'<button class="btn" data-dup="'+m.id+'">Try duplicate</button>':'<div class="line">'+(path.length?'':'<a class="textBtn" href="'+linkTo(routes[m.key])+'">Repair</a>')+'<button class="square" title="Cancel '+m.id+'" aria-label="Cancel '+m.id+'" data-cancel="'+m.id+'">'+icon('trash')+'</button></div>'}</div>`;
}
function display(){
  const r=routeFor(state[network]);
  $('#preview').innerHTML='<b class="'+(r.path.length?'ok':'negative')+'">'+via(r.path)+'</b><a class="textBtn" href="'+linkTo(routes[network])+'">Open diagram '+icon('arrow')+'</a>';
  $('#count').textContent='· '+state.queue.length;
  $('#outbox').innerHTML=state.queue.map(m=>packetRow(m,false)).join('')||'<div class="emptyBlock">'+icon('mail')+'Waiting for a message</div>';
  $('#inbox').innerHTML=state.received.map(m=>packetRow(m,true)).join('')||'<p class="empty">Your first receipt will appear here.</p>';
  $('#all').textContent=queueTimer?'Pause':'Send all';
  $('#next').disabled=!!queueTimer||!state.queue.length;
  $('#all').disabled=!queueTimer&&!state.queue.length;
  all('[data-cancel]').forEach(b=>b.onclick=()=>{
    const m=state.queue.find(m=>m.id===b.dataset.cancel);
    state.queue.splice(state.queue.indexOf(m),1);
    record(m.key,'change',m.id+' cancelled.');if(!state.queue.length)halt();display();
  });
  all('[data-dup]').forEach(b=>b.onclick=()=>{
    const m=state.received.find(m=>m.id===b.dataset.dup);
    finish(m,undefined,m);
    toast('Duplicate '+m.id+' blocked. One receipt kept.');
  });
}
function enqueue(text,urgent){
  const m=addMessage(network,text,urgent);
  if(m&&!pathFor(m).path.length){state.stats.blocked++;save()}
  display();return m;
}
$('#network').value=network;
$('#network').onchange=ev=>{network=ev.target.value;display()};
$('#compose').onsubmit=ev=>{
  ev.preventDefault();const field=$('#bodyText');
  if(!field.value.trim())return toast('Type a message first.');
  if(enqueue(field.value.trim(),ev.submitter?.value==='sos'))field.value='';
};
$('#sample').onclick=()=>{
  if(state.queue.length>97)return toast('Make room for three messages first.');
  enqueue('Team one is ready.',false);enqueue('Team two is ready.',false);enqueue('Urgent · Meet at the gate.',true);
  toast('The last arrival moved ahead of the two normal messages.');
};
function halt(){clearInterval(queueTimer);queueTimer=null}
function dispatch(){
  const m=state.queue.find(m=>pathFor(m).path.length);
  if(m){
    finish(m,messageGraph(m),pathFor(m));toast(m.id+' delivered to '+m.to);
  }else if(state.queue.length)toast('No reachable destination. Open the diagram to reconnect.');
  if(!m||!state.queue.length)halt();
  display();
}
$('#next').onclick=dispatch;
$('#all').onclick=()=>{if(queueTimer){halt();display()}else{queueTimer=setInterval(dispatch,1100);dispatch()}};
display();
