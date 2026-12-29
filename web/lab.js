"use strict";
const editing=page==='builder', disaster=page==='failures', arena=page==='algorithms';
let graph=state.lab, results, selected='dijkstra', index=0, tick, version=0, drag=null, source='Offline engine';
const algs={
  dijkstra:['Dijkstra','Visit the closest unsettled device. Update each neighbor if this path is faster.'],
  bellman:['Bellman–Ford','Each round passes the previous delay estimates to neighbors. Stop when nothing improves.'],
  prim:['Prim','Start at the sender and add the cheapest link to a new device. Restart in each separate group.'],
  kruskal:['Kruskal','Sort links by cost. Union-find skips any link whose ends already belong to the same group.']
};
const original=()=>E.example();
const keyOf=e=>E.pair(e.a,e.b);
const options=id=>graph.nodes.map(n=>'<option '+(n.id===id?'selected':'')+'>'+n.id+'</option>').join('');
const choice=(id,txt,value)=>'<label>'+txt+'<select id="'+id+'">'+options(value)+'</select></label>';
const btn=(id,text,ico='',cls='btn')=>'<button type="button" id="'+id+'" class="'+cls+'">'+(ico?icon(ico):'')+text+'</button>';
const row=(txt,val)=>'<div class="item"><span>'+txt+'</span><b>'+val+'</b></div>';
const byId=id=>graph.nodes.find(n=>n.id===id);
const edgeBy=pair=>graph.edges.find(e=>keyOf(e)===pair);
const stage=()=>$('#graph');
const tree=()=>selected==='prim'||selected==='kruskal';
function edit(text,fn){
  const before=via(routeFor(graph).path);
  undoPush('lab');fn();state.lab=graph;
  const after=via(routeFor(graph).path);
  if(before!==after&&before!=='No route'&&after!=='No route')state.stats.reroutes++;
  record('lab',after==='No route'?'offline':'change',text+' · '+after);refresh();
}
function toggleDevice(id){
  const n=byId(id);
  edit(id+(n.on?' disconnected':' connected'),()=>n.on=!n.on);
}
function toggleLink(k){
  const e=edgeBy(k);
  edit(k+(e.on?' disabled':' restored'),()=>e.on=!e.on);
}
function nodeForm(id){
  const n=byId(id),endpoint=id===graph.start||id===graph.end;
  modal('Device '+id,'<p>'+(n.on?'Online':'Offline')+' · '+graph.edges.filter(e=>[e.a,e.b].includes(id)).length+' links. '+(endpoint?'Change the endpoints before removing this device.':'')+'</p><div class="line">'+btn('power',n.on?'Disconnect':'Reconnect','power','primary')+(endpoint?'':btn('remove','Remove device','trash'))+'</div>');
  $('#power').onclick=()=>{popup.close();toggleDevice(id)};
  if(!endpoint)$('#remove').onclick=()=>{
    popup.close();edit('Removed '+id,()=>{graph.nodes=graph.nodes.filter(n=>n.id!==id);graph.edges=graph.edges.filter(e=>e.a!==id&&e.b!==id)});
  };
}
function linkForm(k){
  const e=k?edgeBy(k):null;
  modal(e?'Edit link '+k:'Add a link',`<form id="linkForm"><div class="two">
    ${choice('node1','From',e?.a||graph.start)}${choice('node2','To',e?.b||graph.end)}
    <label>Delay in ms<input id="delay" type="number" min="1" max="999" required value="${e?.delay||4}"></label>
    <label>Cost<input id="cost" type="number" min="1" max="999" required value="${e?.cost||2}"></label></div>
    <p>Delay affects the fastest route. Cost affects the cheapest network.</p><p class="negative" role="alert" id="error"></p>
    <div class="line"><button class="primary">Save link</button>${e?btn('switch',e.on?'Disable':'Enable')+btn('remove','Remove','trash'):''}</div></form>`);
  if(e){
    $('#node1').disabled=$('#node2').disabled=true;
    $('#switch').onclick=()=>{popup.close();toggleLink(k)};
    $('#remove').onclick=()=>{popup.close();edit('Removed '+k,()=>graph.edges.splice(graph.edges.indexOf(e),1))};
  }
  $('#linkForm').onsubmit=ev=>{
    ev.preventDefault();
    const a=$('#node1').value,b=$('#node2').value,pair=E.pair(a,b);
    if(a===b||!e&&edgeBy(pair))return $('#error').textContent=a===b?'Choose different devices.':'This link exists. Click its number to edit it.';
    if(!e&&graph.edges.length>=600)return $('#error').textContent='Maximum of 600 links.';
    const next={a,b,delay:+$('#delay').value,cost:+$('#cost').value,on:e?e.on:true};
    edit('Saved link '+pair,()=>e?Object.assign(e,next):graph.edges.push(next));
    popup.close();
  };
}
function addNode(){
  if(graph.nodes.length>=100)return toast('Maximum of 100 devices.');
  let n=0,id;
  do{id=n<26?String.fromCharCode(65+n):'N'+(n+1);n++}while(byId(id));
  let point,best=-1;
  for(let x=7;x<=94;x+=8)for(let y=9;y<=92;y+=10){
    const d=Math.min(...graph.nodes.map(n=>Math.hypot(1.45*(n.x-x),n.y-y)));
    if(d>best){point={x,y,id,on:true};best=d}
  }
  edit('Added '+id,()=>graph.nodes.push(point));toast('Added '+id+'. Use Add link to connect it.');
}
function startDrag(ev){
  const el=ev.target.closest('.graphNode');if(!el||ev.button!==0)return;
  const node=byId(el.dataset.node);
  drag={node,x:node.x,y:node.y,px:ev.clientX,py:ev.clientY,pid:ev.pointerId};
}
window.addEventListener('pointermove',ev=>{
  if(!drag||drag.pid!==ev.pointerId)return;
  const dx=ev.clientX-drag.px,dy=ev.clientY-drag.py;
  if(!drag.moved&&Math.hypot(dx,dy)<5)return;
  drag.moved=true;
  const bound=(v,max)=>Math.max(5,Math.min(max,v));
  drag.node.x=bound(drag.x+dx*100/(stage().clientWidth-40),95);
  drag.node.y=bound(drag.y+dy*100/(stage().clientHeight-40),89);
  draw();
});
function drop(ev){
  if(!drag||drag.pid!==ev.pointerId)return;
  const {node,x,y,moved}=drag;drag=null;
  if(!moved)return;
  const next={x:node.x,y:node.y};
  Object.assign(node,{x,y});
  if(ev.type==='pointercancel')return draw();
  const overlap=graph.nodes.some(n=>n!==node&&Math.hypot((n.x-next.x)*(stage().clientWidth-40)/100,(n.y-next.y)*(stage().clientHeight-40)/100)<(graph.nodes.length>16?19:39));
  if(overlap){toast('Move the device a little further from its neighbor.');return draw()}
  edit('Moved '+node.id,()=>Object.assign(node,next));
}
window.addEventListener('pointerup',drop);
window.addEventListener('pointercancel',drop);
function draw(){
  const opts={path:results.dijkstra.path};
  if(editing)Object.assign(opts,{click:nodeForm,edge:linkForm});
  if(disaster)Object.assign(opts,{hot:results.health.critical,bridges:results.health.bridges,click:toggleDevice,edge:toggleLink});
  if(arena){
    const r=results[selected],done=index===r.steps.length;
    if(tree()){
      const accepted=r.steps.slice(0,index).filter(s=>s.startsWith('Add')).length;
      Object.assign(opts,{edges:r.edges.slice(0,accepted),weight:'cost',path:[]});
    }else{
      opts.path=done?r.path:[];
      if(!done)opts.hot=r.steps.slice(0,index).flatMap(s=>selected==='dijkstra'?[s.split(' ')[1]]:[...s.matchAll(/([A-Z][A-Z0-9]*) via/g)].map(m=>m[1]));
    }
  }
  stage().classList.toggle('dense',graph.nodes.length>16);
  graphPicture(stage(),graph,opts);
}
function builderPanel(){
  $('#panel').innerHTML=`<h2>${icon('sliders')} Edit the network</h2><p>Drag devices to move them. Click a device to switch it off or a number to edit its link.</p>
    <div class="line">${btn('add','Add device','plus','primary')}${btn('connect','Add link','link')}</div>
    <div class="two mt">${choice('from','Sender',graph.start)}${choice('to','Receiver',graph.end)}</div>
    <div class="rule"></div><h3>Try this</h3><p>Add a direct link between ${graph.start} and ${graph.end} or change its delay. Compare the new route in the arena.</p>
    <div class="line"><a href="algorithms.html" class="btn">Compare routes ${icon('arrow')}</a><a href="failures.html" class="textBtn">Test failures</a></div>`;
  $('#add').onclick=addNode;$('#connect').onclick=()=>linkForm();
  for(const [field,which,other] of [['from','start','end'],['to','end','start']]){
    $('#'+field).onchange=ev=>edit('Changed endpoints',()=>{
      const id=ev.target.value;if(id===graph[other])graph[other]=graph[which];graph[which]=id;
    });
  }
  $('#extra').innerHTML=`<div class="pair"><section class="card"><h2>${icon('link')} Links · ${graph.edges.length}</h2><div class="scrollList">${graph.edges.map(e=>'<button class="item full" data-edit="'+keyOf(e)+'"><b>'+keyOf(e)+'</b><span>'+e.delay+' ms · cost '+e.cost+'</span><span class="'+(e.on?'ok':'negative')+'">'+(e.on?'Enabled':'Disabled')+'</span></button>').join('')||'<p>Add a link to begin.</p>'}</div></section>
    <section class="card"><h2>${icon('stack')} Active neighbors</h2><div class="scrollList">${Object.entries(E.near(graph)).map(([id,links])=>'<button class="item full" data-editnode="'+id+'"><b>'+id+'</b><span>'+ (links.map(([v])=>v).join(' → ')||'Isolated')+'</span></button>').join('')}</div><p>The Python graph indexes a linked list of neighbors by device ID.</p></section></div>`;
  all('[data-edit]').forEach(b=>b.onclick=()=>linkForm(b.dataset.edit));
  all('[data-editnode]').forEach(b=>b.onclick=()=>nodeForm(b.dataset.editnode));
}
function failurePanel(){
  const {critical,bridges,groups}=results.health;
  const targets=critical.length?critical:results.dijkstra.path.slice(1,-1);
  const offline=graph.nodes.filter(n=>!n.on).map(n=>n.id);
  $('#panel').innerHTML=`<h2>${icon('pulse')} Failure controls</h2><p>Click a device or link to cut it. Click again to restore it. Amber marks a weak point.</p>
   <div class="line">${targets.length?btn('cut','Disconnect '+targets[0],'power','primary'):''}${btn('black','Blackout','bolt')}${btn('heal','Restore all','reset')}</div>
   <div class="rule"></div><h3>Connectivity scan</h3>${row('Critical devices',critical.join(', ')||'None')}${row('Bridges',bridges.map(p=>p.join('–')).join(', ')||'None')}${row('Offline',offline.join(', ')||'None')}
   <p>Removing a critical device or a bridge splits a connected group.</p>`;
  if(targets.length)$('#cut').onclick=()=>toggleDevice(targets[0]);
  $('#black').onclick=()=>edit('Blackout',()=>graph.edges.forEach(e=>e.on=false));
  $('#heal').onclick=()=>edit('Restored all links',()=>[...graph.nodes,...graph.edges].forEach(e=>e.on=true));
  $('#extra').innerHTML=`<div class="pair"><section class="card"><h2>${icon('mesh')} Connected groups · ${groups.length}</h2><p>Devices in separate groups cannot reach one another.</p><div class="line">${groups.map(group=>'<span class="pill">'+group.join(' · ')+'</span>').join('')||'All devices offline'}</div></section>
    <section class="card"><h2>${icon('history')} Outage log</h2>${trail(state.events.filter(e=>e.key==='lab'),4)}</section></div>`;
}
function step(){
  const r=results[selected];
  if(index>=r.steps.length){clearInterval(tick);tick=null}
  $('#steps').innerHTML=`<div class="between"><h3>Step ${index} of ${r.steps.length}</h3><small>${source}</small></div>
   <div class="stepText">${esc(r.steps[index-1]||(!r.steps.length?'No reachable links to examine.':'Ready to start.'))}</div>
   <div class="line">${btn('prevStep','Back')}${btn('runSteps',tick?'Pause':index===r.steps.length?'Replay':'Play',tick?'pause':'play','primary')}${btn('nextStep','Next')}</div>`;
  $('#prevStep').disabled=!index;$('#nextStep').disabled=index>=r.steps.length;$('#runSteps').disabled=!r.steps.length;
  const move=d=>{clearInterval(tick);tick=null;index+=d;step()};
  $('#prevStep').onclick=()=>move(-1);$('#nextStep').onclick=()=>move(1);
  $('#runSteps').onclick=()=>{
    if(tick)return move(0);
    if(index===r.steps.length)index=0;
    tick=setInterval(()=>{index++;step()},1100);step();
  };
  all('[data-step]').forEach(b=>b.classList.toggle('selected',+b.dataset.step===index));
  draw();
}
function arenaPanel(){
  const r=results[selected],forest=results.health.groups.length!==1;
  $('#panel').innerHTML=`<h2>${icon('chart')} ${algs[selected][0]}</h2><p>${algs[selected][1]}</p>
  ${tree()?row(forest?'Forest cost':'Tree cost',r.cost)+row('Links used',r.edges.length):row('Fastest path',via(r.path))+row('Delay',r.delay===null?'Unreachable':r.delay+' ms')}
  <section class="mt" id="steps"></section>`;
  $('#extra').innerHTML=`<div class="pair"><section class="card"><h2>${icon('clock')} Compare all four</h2>
   <p>Time is one run on this device. Compare delay for routes and cost for trees.</p>
   ${Object.keys(algs).map(k=>{const a=results[k];return '<button class="full item" data-alg="'+k+'"><b>'+algs[k][0]+'</b><span>'+(a.edges?'Cost '+a.cost:a.delay===null?'No route':a.delay+' ms')+'</span><small>'+a.ms+' ms</small></button>'}).join('')}
   </section><section class="card"><h2>${icon('stack')} Walkthrough · ${r.checks} link checks</h2>
   <div class="scrollList">${r.steps.map((s,i)=>'<button class="item full" data-step="'+(i+1)+'"><small>'+(i+1)+'</small>'+esc(s)+'</button>').join('')||'<p>No steps on this network.</p>'}</div></section></div>
   ${r.distances?'<section class="card mt"><h2>Delay from '+graph.start+'</h2><div class="line mt">'+Object.entries(r.distances).map(([k,v])=>'<span class="pill">'+k+' · '+(v===null?'∞':v+' ms')+'</span>').join('')+'</div></section>':''}`;
  all('[data-step]').forEach(b=>b.onclick=()=>{clearInterval(tick);tick=null;index=+b.dataset.step;step()});
  all('[data-alg]').forEach(b=>b.onclick=()=>{selected=b.dataset.alg;render()});
  step();
}
function render(){
  clearInterval(tick);tick=null;
  const r=results.dijkstra;
  index=results[selected].steps.length;
  toolbar(btn('undo','Undo','undo')+btn('reset','Reset','reset'));
  $('#undo').disabled=!state.undo.lab.length;
  $('#undo').onclick=()=>{if(undo('lab')){graph=state.lab;record('lab','change','Undid the last change.');refresh()}};
  $('#reset').onclick=()=>edit('Reset example',()=>graph=original());
  const title=arena?(tree()?'Connection cost':'Delay in milliseconds'):editing?'Network map':'Connectivity map';
  root.innerHTML=`${arena?'<div class="tools tabs">'+Object.entries(algs).map(([k,v])=>'<button data-alg="'+k+'" class="btn" aria-pressed="'+(selected===k)+'">'+v[0]+'</button>').join('')+'</div>':''}
  <div class="labLayout"><section class="mapCard">
    <div class="between mapHeader"><h2>${title}</h2><small>${graph.nodes.length} devices · ${graph.edges.length} links</small></div>
    <div id="graph" class="graph"></div>
    <div class="between mapHeader"><div><small>${tree()?'Total cost':'Fastest route'}</small><h2 class="${tree()||r.path.length?'ok':'negative'}">${tree()?results[selected].cost:via(r.path)+(r.path.length?' · '+r.delay+' ms':'')}</h2></div>
    <a class="textBtn" href="${editing?'messages.html?network=lab':'builder.html'}">${editing?'Send a message':'Edit network'} ${icon('arrow')}</a></div>
  </section><section class="card" id="panel"></section></div><div class="mt" id="extra"></div>`;
  if(editing){stage().onpointerdown=startDrag;builderPanel()}
  if(disaster)failurePanel();
  if(arena)arenaPanel();
  draw();
}
function refresh(){
  const number=++version;
  results=E.analyze(graph);source='Browser';render();
  if(isDesktop)postAPI('graph',graph).then(result=>{
    if(number!==version||drag)return;
    results=result;source='Python';
    if(arena&&!tick)render();else draw();
  }).catch(()=>toast('Using the offline engine. Restart Python to reconnect.'));
}
new ResizeObserver(()=>{if(stage())draw()}).observe(root);
refresh();
