"use strict";
const tour=page==='tour';
let kind=page==='hybrid'?'hybrid':'mesh',g=tour?E.example(kind):state[kind];
let route=routeFor(g),speed=1,paused=false,anim=null,deliveryTimer=null,progress=0,movingSince=0,period=0;
let current=null,chapter=0,auto=tour&&!state.lite,tourTimer;
const lessons=[
  ['mesh','11','Start with the lowest delay','A sends through B. Two links take 2 + 3 = 5 ms. The route through C would take 8 ms.'],
  ['mesh','01','B loses its connection','The sender retries through C. A different route keeps the message moving.'],
  ['mesh','00','Both relays are offline','No complete route exists. A holds the message in its queue.'],
  ['mesh','10','B reconnects','The oldest waiting message leaves first. The receiver can identify a retry by its message ID.'],
  ['hybrid','011','The laptop has no Wi-Fi','A sends by Bluetooth to phone B. B uses local Wi-Fi to reach phone C.'],
  ['hybrid','111','Direct Wi-Fi returns','A can now reach C directly. The next message skips the relay.']
];
function layout(){
  toolbar((tour?'<a class="btn" href="mesh.html">Try it yourself</a>':'<a class="btn" href="field.html">'+icon("radio")+'Device map</a><a class="btn overview" href="tour.html">'+icon("play")+'Guided demo</a>')+'<button class="square" id="help" title="Explain this route" aria-label="Explain this route">'+icon("info")+'</button>');
  root.innerHTML=`<section class="mapCard">
    ${stageShell(kind)}
    <div class="readout">
      <div><small>Current route</small><strong id="route"></strong></div>
      <div><small>Delay</small><strong id="delay"></strong></div>
      <div><small>Hops</small><strong id="hops"></strong></div>
      <div><small>Queued</small><strong id="queued"></strong></div>
      ${tour?'':'<button class="primary" id="send">'+icon("send")+'Send packet</button>'}
    </div></section>
    <section id="links"></section>
    ${tour?`<section class="card lecture"><div class="between"><span id="progress"></span><button id="auto" class="btn"></button></div><h2 id="lesson"></h2><p id="spoken"></p><div class="line"><button class="btn" id="before">Previous</button><button class="primary" id="after">Next step</button></div></section>`:
    `<div class="pair bottom"><section class="card"><div class="between"><h2>${icon("radio")} What’s happening</h2><button class="textBtn" id="math">See calculation</button></div><p id="narration" aria-live="polite"></p>
      <div id="actions" class="line"></div></section>
      <section class="card"><div class="between"><h2>${icon("history")} Event log</h2><a class="textBtn" href="activity.html">View history</a></div><div id="events"></div></section>
    </div>`}
  `;
  const info=()=>{
    const r=routeFor(g);
    const rows=(kind==='mesh'?[[0,1],[2,3]]:[[0],[1,2]]).map(indices=>{
      const edges=indices.map(i=>g.edges[i]),ids=[edges[0].a,...edges.map(e=>e.b)];
      const ok=ids.every(id=>g.nodes.find(n=>n.id===id).on)&&edges.every(e=>e.on);
      const sum=edges.reduce((a,b)=>a+b.delay,0);
      return '<div class="item"><b>'+via(ids)+'</b><span>'+(ok?(edges.length===1?'':edges.map(e=>e.delay).join(' + ')+' = ')+sum+' ms':'Unavailable')+'</span></div>';
    });
    modal("Why this route?",rows.join('')+'<p>'+(!r.path.length?'There is no complete path. Messages will wait.':'Dijkstra chooses the smallest total delay, '+r.delay+' ms. It starts at A and improves each neighbor’s estimate.')+'</p><ol>'+r.steps.map(s=>'<li>'+s+'</li>').join('')+'</ol><p>These delays are examples. The animation is slowed down for class.</p>');
  };
  $("#help").onclick=info;
  if(!tour){
    $("#math").onclick=info;
    $("#send").onclick=()=>send("Test message",false);
  }
  $("#reset").onclick=()=>{
    if(tour){selectStep(0);return}
    stop();progress=0;paused=false;speed=1;
    undoPush(kind);state[kind]=E.example(kind);g=state[kind];route=routeFor(g);
    record(kind,'change','Restored starting links.');paint();
  };
  $("#undo").hidden=tour;
  $("#undo").onclick=()=>{if(undo(kind)){g=state[kind];reroute("Undid the last change.")}};
  $("#pause").onclick=()=>{stop();paused=!paused;if(tour&&paused)setAuto(false);takeNext();metrics();start()};
  $("#speed").onclick=()=>{stop();speed=speed===1?2:speed===2?0.5:1;metrics();start()};
  if(tour){
    $("#before").onclick=()=>{auto=false;selectStep(chapter-1)};
    $("#after").onclick=()=>{auto=false;selectStep((chapter+1)%lessons.length)};
    $("#auto").onclick=()=>{if(paused){paused=false;metrics();start()}setAuto(!auto)};
  }
  night($(".night"),kind==='hybrid');
}
function metrics(){
  const ok=route.path.length>0,q=tour?[]:state.queue.filter(m=>m.key===kind);
  $("#route").innerHTML=ok?route.path.map(n=>'<b>'+n+'</b>').join(icon("arrow")):'<span class="warn">No route</span>';
  $("#delay").innerHTML=ok?route.delay+' <em>ms</em>':'—';
  $("#hops").textContent=ok?route.path.length-1:'—';
  $("#queued").textContent=tour?(ok?0:1):q.length;
  $("#status").className=ok?'':'offline';
  $("#status").innerHTML='<i></i>'+(paused?'Paused':!ok?'Waiting for a route':current?'Sending '+current.id:tour?'Simulation':'Route active');
  $("#pause").innerHTML=icon(paused?'play':'pause');$("#pause").title=paused?'Resume':'Pause';
  $("#pause").setAttribute("aria-label",$("#pause").title);
  $("#speed").textContent=speed+'×';
  $(".world").classList.toggle('paused',paused);
  if(tour)return;
  $("#undo").disabled=!state.undo[kind].length;
  $("#send").innerHTML=icon('send')+(!ok||paused?'Queue packet':'Send packet');
  const text=!ok?"No route reaches "+g.end+". Queue a packet, then reconnect a path to deliver it.":
    kind==='mesh'?(route.path.includes('B')?'A uses B because it takes 5 ms. Disconnect B to see the route change.':'A now uses C. The message still reaches D in 8 ms.'):
    route.path.length===2?"A reaches C over Wi-Fi in one hop. Turn off direct Wi-Fi to use B.":"A sends to B over Bluetooth. B forwards the message to C over Wi-Fi.";
  $("#narration").textContent=text;
  $("#actions").innerHTML='<button id="blackout" class="btn">'+icon("bolt")+(ok?'Cut all routes':'Restore routes')+'</button><a class="btn" href="messages.html?network='+kind+'">'+icon('mail')+'Custom message</a>';
  $("#blackout").onclick=()=>{undoPush(kind);
    if(kind==='mesh')g.nodes.filter(n=>'BC'.includes(n.id)).forEach(n=>n.on=!ok);
    else {g.edges.forEach(e=>e.on=!ok);g.nodes[1].on=true}
    reroute(ok?'All routes cut.':'Restored all routes.');
  };
  $("#actions").insertAdjacentHTML('beforeend','<button class="btn" id="study">'+icon('chart')+'Analyze route</button>');
  $("#study").onclick=()=>{
    undoPush('lab');state.lab=copy(g);
    record('lab','change','Loaded the '+names[kind].toLowerCase()+' diagram. Undo restores the previous builder network.');
    location.href=linkTo('algorithms');
  };
  $("#events").innerHTML=trail(state.events.filter(e=>e.key===kind),3);
}
function toggle(key){
  if(tour)setAuto(false);else undoPush(kind);
  let label,on;
  if(kind==='mesh'||key==='relay'){
    const n=g.nodes[kind==='mesh'?1+Number(key):1];
    n.on=!n.on;on=n.on;label='Relay '+n.id;
  }else{
    const e=g.edges[Number(key)];
    e.on=!e.on;on=e.on;label=['Direct Wi-Fi','Bluetooth','Relay Wi-Fi'][Number(key)];
  }
  reroute(label+(on?' connected.':' disconnected.'));
  if(tour)$("#spoken").textContent=label+(on?' connected. ':' disconnected. ')+(route.path.length?'The new route is '+via(route.path)+'.':'There is no complete route. Reconnect a link or continue.');
}
function reroute(text){
  const before=via(route.path);
  stop();route=routeFor(g);
  const changed=before!==via(route.path);
  if(changed)$("#toast").hidden=true;
  if(changed)progress=0;
  if(!tour){
    if(changed&&route.path.length&&before!=='No route')state.stats.reroutes++;
    record(kind,!route.path.length?'offline':'change',text+" "+(route.path.length?via(route.path)+' · '+route.delay+' ms':'Queue waiting.'));
  }
  paint();
  if(changed&&!state.lite){
    $("#route").animate([{opacity:.4,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:320});
    $(".world").animate([{boxShadow:'inset 0 0 45px '+(route.path.length?'#58ffe142':'#ff728a4d')},{boxShadow:'inset 0 0 0 transparent'}],{duration:610});
  }
}
function stop(){
  if(movingSince)progress=Math.min(.999,(performance.now()-movingSince)/period);
  movingSince=0;clearTimeout(deliveryTimer);anim?.cancel();anim=null;
}
function send(text,urgent){
  const m=addMessage(kind,text,urgent);if(!m)return;
  if(!route.path.length){state.stats.blocked++;save();toast(m.id+" waiting at A")}
  if(!current){stop();progress=0}
  paint();
}
let travel=[];
function start(){
  if(!travel.length||!route.path.length||document.hidden)return;
  const parcel=$(".parcel");if(!parcel)return;
  const hops=route.path.length-1;
  period=(current?1950:1850)*hops/speed;
  const frames=travel.map(([x,y],i)=>{
    const [x2,y2]=travel[Math.min(i+1,travel.length-1)];
    const angle=i===travel.length-1?0:Math.atan2(y2-y,x2-x)*180/Math.PI+42;
    return {transform:'translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) rotate('+angle+'deg)',opacity:i===0||i===travel.length-1?0:1};
  });
  parcel.hidden=state.lite&&!current;
  if(!parcel.hidden){
    anim=parcel.animate(frames,{duration:period,fill:'both',easing:'linear'});
    anim.currentTime=period*progress;
    if(paused)anim.pause();
  }
  if(paused||(!current&&state.lite))return;
  movingSince=performance.now()-period*progress;
  deliveryTimer=setTimeout(()=>{
    movingSince=0;progress=0;anim?.cancel();
    if(current){
      if(finish(current,g,route))toast(current.id+" delivered to "+g.end);
      current=null;takeNext();metrics();
    }
    start();
  },period*(1-progress));
}
function takeNext(){
  if(tour)return;
  current=state.queue.find(m=>m.key===kind)||null;
  if(current){
    if(route.path.length&&!paused)current.started=true;
    else current.started=false;
    save();
  }
}
function paint(){
  stop();takeNext();metrics();
  const links=$("#links");
  links.hidden=kind!=='hybrid';
  if(!links.hidden){
    links.innerHTML=g.edges.map((e,i)=>'<button data-link="'+i+'" aria-pressed="'+e.on+'">'+icon(i===1?'bt':'wifi')+['Direct Wi-Fi','Bluetooth','Relay Wi-Fi'][i]+'<em>'+(e.on?'On':'Off')+'</em></button>').join('');
    all('[data-link]').forEach(b=>b.onclick=()=>toggle(b.dataset.link));
  }
  travel=scenic($(".world"),kind,g,route,toggle)||[];
  start();
}
function setAuto(value){
  clearTimeout(tourTimer);auto=value;
  $("#auto").innerHTML=icon(auto?'pause':'play')+(auto?'Pause story':'Play story');
  if(auto&&!document.hidden)tourTimer=setTimeout(()=>{if(chapter===lessons.length-1)setAuto(false);else selectStep(chapter+1)},5800);
}
function selectStep(n){
  stop();chapter=n;paused=false;progress=0;
  const [type,bits,title,speech]=lessons[n];
  kind=type;g=E.example(kind);
  if(kind==='mesh'){g.nodes[1].on=bits[0]==='1';g.nodes[2].on=bits[1]==='1'}
  else g.edges.forEach((e,k)=>e.on=bits[k]==='1');
  route=routeFor(g);layout();
  if(!state.lite) $(".lecture").animate([{opacity:.4,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:430,easing:'ease-out'});
  $("#progress").textContent='Step '+(n+1)+' of '+lessons.length;
  $("#lesson").textContent=title;$("#spoken").textContent=speech;
  $("#before").disabled=!n;$("#after").textContent=n===lessons.length-1?'Start again':'Next step';
  setAuto(auto);paint();
}
if(tour)selectStep(0);
else {layout();if(!state.events.some(e=>e.key===kind))record(kind,'change','Initial route · '+via(route.path));paint()}
new ResizeObserver(()=>{night($(".night"),kind==='hybrid');paint()}).observe(root);
document.addEventListener('visibilitychange',()=>{stop();if(!document.hidden)start();if(tour)setAuto(auto)});
window.addEventListener('motionchange',()=>{if(tour&&state.lite)setAuto(false);paint()});
