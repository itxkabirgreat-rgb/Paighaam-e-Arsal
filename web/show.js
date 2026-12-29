'use strict';
// The three presentation views never write to the editable graph.
function presentation(api){
  const X=Experiments;
  const modes={
    build:['compass','Build','Network editor'],
    race:['duel','Compare','Route comparison'],
    walk:['trace','Dijkstra','Dijkstra walkthrough'],
    drill:['bolt','Outage drill','Outage drill']
  };
  let mode='build', chosen='', index=0, size=0, rate=1;
  let g, route, alternative, steps, outage, projection;
  let running=false, clock=0, last=null, job=0, tracks=[], duration=0, wasPlaying=false;
  const tray=$('#deck'), stage=$('#stage'), panel=$('#inspector');
  const durationStep=()=>mode==='walk'?2150:3200;
  const ids=path=>path.join(' → ');
  const label=id=>id.includes('-')?'Link '+id.replace('-','–'):'Device '+id;
  const time=r=>r?.path.length?r.delay+' ms':'No route';
  const chipPath=r=>r.path.map(id=>api.chip(id)).join('<span class="miniArrow">→</span>');
  const percent=(v,max)=>Math.max(0,Math.min(100,100*v/(max||1)));
  $('#modeDock').innerHTML=Object.entries(modes).map(([id,[ico,title]])=>
    `<button data-mode="${id}" aria-pressed="false">${icon(ico)}<span>${title}</span></button>`).join('');
  all('button[data-mode]').forEach(b=>b.onclick=()=>switchMode(b.dataset.mode));
  $('#quickRun').onclick=()=>togglePlay();
  $('#quickStep').onclick=()=>jump(index+1);
  $('#modeNote').onclick=()=>panel.scrollIntoView({block:'start',behavior:state.lite?'auto':'smooth'});
  function switchMode(next){
    if(mode===next)return;
    if(api.busy()){api.notify('Let the packet arrive before switching views.');return}
    if(mode==='build')panel.dataset.scroll=panel.scrollTop;
    api.endLesson();
    mode=next;chosen='';
    stage.dataset.mode=panel.dataset.mode=mode;
    stage.classList.toggle('exploring',mode!=='build');
    panel.classList.toggle('exploring',mode!=='build');
    tray.hidden=mode==='build';
    $('#miniBar').hidden=mode==='build';
    all('button[data-mode]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.mode===mode));
    $('#lessonBtn').hidden=mode!=='build';
    $('#modeNote').hidden=mode==='build';
    $('#eventsBtn').hidden=mode!=='build';
    $('#settingsBar').hidden=mode==='build';
    panel.scrollTop=mode==='build'?Number(panel.dataset.scroll||0):0;
    rebuild();api.paint();
  }
  function setRate(){
    rate=rate===1 ? 2 : rate===2 ? 0.5 : 1;
    all('.pace').forEach(el=>el.textContent=rate+'×');
    api.notify('Playback speed · '+rate+'×');
  }
  $('#speed').onclick=setRate;
  function stop(){
    cancelAnimationFrame(job);running=false;last=null;job=0;
  }
  function clearMarks(){
    $('#comparisonDots').innerHTML='';
    stage.classList.remove('failed','finished','inMotion');
    $('#sceneBadge').hidden=true;
  }
  function rebuild(){
    stop();clearMarks();wasPlaying=false;
    ({model:g,route}=api.read());
    clock=0;index=0;steps=[];outage=null;alternative=null;size=0;tracks=[];projection=null;
    if(mode==='build'){tray.replaceChildren();return}
    if(mode==='race'){
      alternative=X.alternative(g,route,api.bellman());
      if(alternative)tracks=[route,alternative].map(r=>X.legs(g,r));
      duration=4800;
    }else if(mode==='walk'){
      steps=X.walk(g).frames;size=steps.length;
    }else{
      outage=X.drill(g,route,chosen,api.bellman());
      if(outage){size=4;chosen=outage.fault}
    }
    const hasPlayer=!!(tracks.length||size);
    const subheading={race:'Compare two paths',walk:'Dijkstra’s algorithm',drill:'Simulated failure'}[mode];
    const title=modes[mode][2];
    const controls=`<div class="playbackBox">
      <div class="playControls">
      ${mode==='race'?'':'<button id="stepPrev" class="btn" aria-label="Previous step">'+icon('prev')+'</button>'}
      <button class="primary" id="runShow"></button>
      ${mode==='race'?'':'<button id="stepNext" class="btn" aria-label="Next step">'+icon('next')+'</button>'}
      <button id="showSpeed" class="btn pace" title="Change playback speed" aria-label="Change playback speed">${rate}×</button></div>
      <input type="range" id="seek" aria-label="Playback position" min="0" max="${mode==='race'?1000:size-1}" value="0" step="1">
      <div class="between"><span id="position"></span><span>${mode==='race'?'Simulated time':'Step by step'}</span></div></div>`;
    tray.innerHTML=`<section class="showBody">
      <div class="between showHeader"><h2>${icon(modes[mode][0])}${title}</h2>
      <button aria-label="Back to editor" id="closeDeck" title="Back to editor">${icon('close')}</button></div>
      <div class="showSub">${subheading} <span>·</span> ${g.start} → ${g.end}</div>
      <div id="showIntro"></div>${hasPlayer?controls:''}
      <div id="report"></div>
      <button id="backEdit" class="btn full">${icon('build')}Edit network</button>
      </section>`;
    $('#quickStep').hidden=mode==='race'||!size;
    $('#quickRun').hidden=!hasPlayer;
    $('#closeDeck').onclick=$('#backEdit').onclick=()=>switchMode('build');
    if(!hasPlayer){
      const message=route.path.length?'There is only one active path. Add a link to create a second path.':'There is no path between these devices. Check the endpoints and connect the network.';
      $('#showIntro').innerHTML=`<div class="showCard emptyView">${icon('link')}<h3>${route.path.length?'No second path':'No active route'}</h3><p>${message}</p></div>`;
      note(message);return;
    }
    $('#runShow').onclick=togglePlay;
    $('#showSpeed').onclick=setRate;
    if(mode!=='race'){
      $('#stepPrev').onclick=()=>jump(index-1);
      $('#stepNext').onclick=()=>jump(index+1);
    }
    $('#seek').oninput=e=>jump(+e.target.value);
    if(mode==='race')racePanel();
    if(mode==='walk')walkPanel();
    if(mode==='drill')drillPanel();
    refresh();
  }
  function positionText(){
    if(mode==='race')return (clock/duration*alternative.delay).toFixed(1)+' / '+alternative.delay+' ms';
    return 'Step '+(index+1)+' of '+size;
  }
  function buttons(){
    if(!$('#runShow'))return;
    const done=mode==='race'?clock>=duration:index===size-1;
    const word=running?'Pause':done?'Replay':clock>0||index>0?'Play':({race:'Race packets',walk:'Play steps',drill:'Run drill'})[mode];
    $('#runShow').disabled=mode!=='race'&&size===1;
    $('#quickRun').disabled=$('#runShow').disabled;
    $('#runShow').innerHTML=icon(running?'pause':done?'reset':'play')+word;
    $('#quickRun').innerHTML=icon(running?'pause':done?'reset':'play')+word;
    stage.classList.toggle('inMotion',running);
    if(mode!=='race'){
      $('#stepPrev').disabled=index===0;
      $('#stepNext').disabled=$('#quickStep').disabled=done;
    }
    stage.classList.toggle('finished',done);
  }
  function note(text){
    if($('#modeNote').textContent!==text)$('#modeNote').textContent=text;
    if($('#miniTitle').textContent!==modes[mode][2])$('#miniTitle').textContent=modes[mode][2];
  }
  function refresh(){
    if(mode==='race'){
      projection={path:route.path,alternate:alternative.path};
      updateRace();
    }else if(mode==='walk')updateWalk();
    else updateDrill();
    if(mode!=='race')$('#seek').value=index;
    $('#position').textContent=positionText();
    buttons();
  }
  function jump(value){
    if(!$('#runShow'))return;
    stop();
    if(mode==='race')clock=value*duration/1000;
    else{index=Math.max(0,Math.min(size-1,value));clock=0}
    refresh();api.paint();
  }
  function togglePlay(){
    if(!$('#runShow'))return;
    if(running){stop();buttons();return}
    if(mode==='race'?clock>=duration:index===size-1)jump(0);
    running=true;last=null;
    buttons();job=requestAnimationFrame(tick);
  }
  function tick(now){
    if(!running)return;
    const elapsed=last===null?0:Math.max(0,now-last);last=now;
    clock+=elapsed*rate;
    if(mode==='race'){
      if(clock>=duration){clock=duration;stop()}
      updateRace();
      if(!running)buttons();
    }else if(clock>=durationStep()){
      clock=0;index=Math.min(index+1,size-1);
      if(index===size-1)stop();
      refresh();api.paint();
    }
    if(running)job=requestAnimationFrame(tick);
  }
  function racePanel(){
    const diff=alternative.delay-route.delay;
    $('#showIntro').innerHTML=`<div class="raceRows">${[route,alternative].map((r,i)=>`
      <div class="raceLane ${i?'goldLane':''}"><div class="between"><strong>${i?'Alternative':'Active route'}</strong><b>${time(r)}</b></div>
      <div class="chipRoute">${chipPath(r)}</div><div class="progressLane"><div></div></div></div>`).join('')}</div>`;
    $('#comparisonDots').innerHTML=[0,1].map(i=>`<div class="runner ${i?'goldLane':''}">${icon('send')}</div>`).join('');
    $('#report').innerHTML=`<div class="resultBox"><strong>${diff?'The active route saves '+diff+' ms':'Both paths cost the same'}</strong><p>${diff?'The next cheapest path costs '+alternative.delay+' ms.':'The two paths tie at '+route.delay+' ms.'} The packets start together. Each weight adds one simulated millisecond.</p></div><p class="footHint">Select a weight on the diagram to compare again.</p>`;
    note('Two paths · '+time(route)+' and '+time(alternative));
  }
  function updateRace(){
    const elapsed=clock>=duration?alternative.delay:clock/duration*alternative.delay;
    const pos=$('#position');
    const stamp=positionText();
    if(pos.textContent!==stamp)pos.textContent=stamp;
    $('#seek').value=Math.round(1000*clock/duration);
    const lanes=all('.raceLane');
    tracks.forEach((track,i)=>{
      const r=i?alternative:route;
      const portion=percent(elapsed,r.delay);
      lanes[i].querySelector('.progressLane div').style.transform='scaleX('+portion/100+')';
      lanes[i].classList.toggle('arrived',portion>=100);
    });
    if(clock===duration)note(route.delay===alternative.delay?'Tie · Both paths took '+time(route):'Both delivered · Active route won by '+(alternative.delay-route.delay)+' ms');
    else if(elapsed>=route.delay)note('Active route delivered · Waiting for the other packet');
    else if(clock>0)note('Racing packets · Time follows the link weights');
    else note('Two paths · '+time(route)+' and '+time(alternative));
    placeRunners();
  }
  function placeRunners(){
    if(mode!=='race'||!tracks.length||!api.picture())return;
    const elapsed=clock>=duration?alternative.delay:clock/duration*alternative.delay;
    all('.runner').forEach((el,i)=>{
      el.hidden=!clock||state.lite||elapsed>=(i?alternative:route).delay;
      if(el.hidden)return;
      const leg=X.locate(tracks[i],elapsed);
      const curve=api.picture().curves[leg.id];
      if(!curve)return;
      const reverse=curve.from!==leg.from;
      const t=reverse?1-leg.t:leg.t;
      const p=curve.at(t),q=curve.at(t+(reverse?-.001:.001));
      const angle=Math.atan2(q.y-p.y,q.x-p.x);
      const offset=tracks[1-i].some(part=>part.id===leg.id)?(i?10:-10):0;
      el.style.transform=`translate(${p.x-Math.sin(angle)*offset}px,${p.y+Math.cos(angle)*offset}px) translate(-50%,-50%) rotate(${angle*180/Math.PI+45}deg)`;
    });
  }
  function walkPanel(){
    $('#showIntro').innerHTML='<div class="showCard" id="stepExplanation" aria-live="polite"></div>';
    $('#report').innerHTML=`<h3>Distance from ${g.start}</h3><div id="costTable"></div>
      <p class="footHint">Amber marks the current device. Mint means the shortest distance is final. A dash means the device is offline. ∞ means no known path yet.</p>`;
  }
  function updateWalk(){
    const step=steps[index],id=step.node,done=index===steps.length-1,goal=id===g.end;
    projection={path:step.path,step};
    const costs=step.improved.map(n=>n+' = '+step.dist[n]).join(', ');
    const text=goal?'The destination is settled. '+ids(step.path)+' has the lowest total weight.':
       done?'No more devices are reachable. There is no path to '+g.end+'.':
       costs?'Update the best known distances to '+costs+'.':'No shorter connection was found. Visit the closest remaining device next.';
    $('#stepExplanation').innerHTML=`<small>Visit ${index+1} of ${steps.length}</small><h3>${goal?'Reached':'Visit'} ${id} · ${step.dist[id]} ms</h3><p>${text}</p>`;
    $('#costTable').innerHTML=g.nodes.map(n=>{
      const v=step.dist[n.id];
      const which=n.id===id?'now':step.settled.includes(n.id)?'final':step.improved.includes(n.id)?'fresh':'';
      return `<div class="costCell ${which}">${api.chip(n.id)}<b>${!n.on?'—':Number.isFinite(v)?v:'∞'}</b></div>`;
    }).join('');
    note('Visit '+id+' at '+step.dist[id]+' ms · '+text);
  }
  function drillPanel(){
    $('#showIntro').innerHTML=`<label class="faultChoice">Simulate losing<select id="fault">${outage.targets.map(t=>`<option value="${t}" ${t===chosen?'selected':''}>${label(t)}</option>`).join('')}</select></label>
    <div class="showCard" aria-live="polite" id="stepExplanation"></div>`;
    $('#fault').onchange=e=>{chosen=e.target.value;rebuild();api.paint()};
    $('#report').innerHTML=`<h3>Drill timeline</h3><div id="timeline"></div><p class="footHint">This is a preview. Your saved network and delivery totals stay unchanged.</p>`;
  }
  function updateDrill(){
    const cut=index===1||index===2;
    const {backup,fault,disrupted}=outage;
    const blocked=!backup.path.length;
    const path=index===1?[]:index===2?backup.path:route.path;
    const names=['Original route',label(fault)+' offline',blocked?'No backup path':'Backup route','Connection restored'];
    const detail=[
      ids(route.path)+' · '+time(route)+'. Watch what happens when '+label(fault).replace(/^./,c=>c.toLowerCase())+' goes down.',
      'The current path has broken. Check which remaining links can reach '+g.end+'.',
      blocked?'The destination is isolated from '+g.start+'. Delivery must wait for a link to return.':
      ids(backup.path)+' · '+time(backup)+'. '+(backup.delay===route.delay?'The new path costs the same.':'The detour adds '+(backup.delay-route.delay)+' ms.'),
      label(fault)+' is back. The original path costs '+time(route)+'.'
    ];
    projection={path,display:cut?disrupted:g,failed:cut?fault:'',waiting:index===1};
    stage.classList.toggle('failed',cut);
    $('#stepExplanation').innerHTML=`<small>Phase ${index+1} of 4</small><h3>${names[index]}</h3><p>${detail[index]}</p>`;
    $('#timeline').innerHTML=names.map((n,i)=>`<button data-frame="${i}" aria-current="${index===i}"><span>${i+1}</span>${n}${i<index?icon('check'):''}</button>`).join('');
    all('[data-frame]').forEach(el=>el.onclick=()=>jump(+el.dataset.frame));
    note(names[index]+' · '+detail[index]);
  }
  function afterDraw(){
    if(mode==='build'||!projection)return;
    placeRunners();
    const step=projection.step;
    for(const host of all('#hosts .host')){
      const id=host.dataset.node;
      host.classList.toggle('visiting',step?.node===id);
      host.classList.toggle('visited',!!step?.settled.includes(id));
      host.classList.toggle('faultHost',projection.failed===id);
      const badge=host.querySelector('.nodeCost');
      if(step){
        host.classList.toggle('rightSide',api.picture().points[id].x>api.picture().w*.8);
        badge.hidden=false;
        badge.textContent=step.dist[id]===undefined?'—':Number.isFinite(step.dist[id])?step.dist[id]+' ms':'∞';
      }
    }
    const data=$('#sceneBadge');
    data.hidden=false;
    data.innerHTML=mode==='race'?'<span>Active · '+time(route)+'</span><span>Alternative · '+time(alternative)+'</span>':
      mode==='walk'?'<span>Visit '+step.node+' · '+step.dist[step.node]+' ms</span><span>'+step.settled.length+' settled</span>':
      '<span>Drill · '+(projection.failed?label(projection.failed)+' offline':'Connected')+'</span><span>'+(projection.waiting?'Checking paths':time(index===2?outage.backup:route))+'</span>';
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&running){stop();buttons()}
  });
  window.addEventListener('motionchange',placeRunners);
  document.addEventListener('keydown',e=>{
    if(mode==='build'||$('#popup').open||e.ctrlKey||e.altKey||e.metaKey||e.target.closest('select,input,textarea'))return;
    if(e.key==='Escape'){switchMode('build');return}
    if(!$('#runShow'))return;
    if(e.code==='Space'&&!e.target.closest('button,a')){e.preventDefault();togglePlay()}
    if(mode!=='race'&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();jump(index+(e.key==='ArrowRight'?1:-1));
    }
  });
  $('#popup').addEventListener('beforetoggle',ev=>{
    if(ev.newState==='open'&&running){stop();buttons();wasPlaying=true}
    else if(ev.newState==='closed'&&wasPlaying){
      wasPlaying=false;
      if($('#runShow')&&!running)togglePlay();
    }
  });
  stage.dataset.mode=panel.dataset.mode=mode;
  $('button[data-mode=build]').setAttribute('aria-pressed','true');
  return {rebuild,afterDraw,view:()=>projection,edit:()=>switchMode('build'),speed:()=>rate,
    locked:()=>mode==='drill'&&!!outage,
    faultHint:()=>api.notify('Return to Build to edit the network during a drill.')};
}

function networkShelf(graph,load){
  const key='paighaam.shelf.1';
  let entries=[],storage=true;
  try{
    const value=JSON.parse(localStorage.getItem(key)||'[]');
    if(Array.isArray(value))entries=value;
  }catch{storage=false}
  function persist(next){
    try{localStorage.setItem(key,JSON.stringify(next));entries=next;return true}
    catch{toast('Storage unavailable. Try the local Python app.');return false}
  }
  function refresh(){
    modal('Saved networks',`<p id="shelfHint">${storage?'Save up to eight diagrams in this browser on this device.':'Browser storage is unavailable here. Try the local Python app.'}</p>
      <form id="saveForm" class="line mt"><input id="savedName" aria-label="Network name" placeholder="Name this network" autocomplete="off" required maxlength="32">
      <button class="primary" type="submit" ${entries.length>=8||!storage?'disabled':''}>${icon('bookmark')}Save</button></form>
      <div class="shelfList">${entries.map(({name,graph:g},i)=>`<div class="shelfRow">
        <button class="openSave" data-load="${i}">${icon('simulator')}<span>${esc(name)}<small>${g.nodes.length} devices · ${g.edges.length} links · ${g.start} → ${g.end}</small></span>${icon('arrow')}</button>
        <button class="square negative" aria-label="Delete ${esc(name)}" data-erase="${i}">${icon('trash')}</button></div>`).join('')}</div>
        ${entries.length>=8?'<p>Delete a saved copy to free up a space.</p>':''}`);
    $('#saveForm').onsubmit=e=>{
      e.preventDefault();
      const name=$('#savedName').value.trim();
      if(!name||entries.some(o=>o.name.toLowerCase()===name.toLowerCase())){
        $('#shelfHint').textContent='Choose a different, non-empty name.';return;
      }
      if(storage&&entries.length<8&&persist([{name,graph:copy(graph)},...entries])){
        refresh();$('#shelfHint').textContent='Saved “'+name+'” in this browser.';
      }
    };
    all('[data-load]').forEach(b=>b.onclick=()=>{
      const entry=entries[+b.dataset.load];
      $('#popup').close();load(copy(entry.graph));toast('Opened “'+entry.name+'”');
    });
    all('[data-erase]').forEach(b=>b.onclick=()=>{
      const i=+b.dataset.erase;
      modal('Delete saved network?',`<p>Remove “${esc(entries[i].name)}” from this browser? The open diagram will stay as it is.</p>
        <div class="line mt"><button class="btn" id="cancelDelete">Cancel</button><button class="btn negative" id="eraseSave">Delete saved copy</button></div>`);
      $('#cancelDelete').onclick=refresh;
      $('#eraseSave').onclick=()=>{if(persist(entries.filter((_,j)=>i!==j)))refresh()};
    });
  }
  refresh();
}

// The light curtains are rasterized once per screen size. Only their composite
// layer moves, keeping the packet animation independent of background detail.
function drawSky(canvas){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const dpr=Math.min(1.5,window.devicePixelRatio||1);
  if(canvas.width===Math.round(w*dpr)&&canvas.height===Math.round(h*dpr)&&canvas.dataset.ready)return;
  canvas.dataset.ready='1';
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const c=canvas.getContext('2d');c.scale(dpr,dpr);
  c.globalCompositeOperation='lighter';
  function ribbon(phase,colors,top){
    c.save();
    if(!top){c.translate(w,h);c.scale(-1,-1)}
    for(let x=-4;x<=w+4;x+=1.6){
      const t=x/w;
      const wave=.5+.5*Math.sin(phase+t*9+1.8*Math.sin(t*6));
      const intensity=.17+.79*wave*wave;
      const y=h*((top ? 0.21 : 0.17)+.093*Math.cos(phase+t*6)+.032*Math.sin(t*17+phase)+.018*Math.sin(t*28));
      const len=h*(.135+.16*wave+.025*Math.sin(t*48));
      const incline=len*(.38+.27*Math.cos(t*6+phase));
      const a=c.createLinearGradient(x,y+len*.24,x-incline,y-len);
      const color=colors[Math.floor(t*colors.length+1)%colors.length]||colors[0];
      a.addColorStop(0,color+'00');a.addColorStop(.16,color+'4e');
      a.addColorStop(.25,color+'8e');a.addColorStop(.38,color+'4f');
      a.addColorStop(1,color+'00');
      c.fillStyle=a;
      c.globalAlpha=intensity*(.46+.18*Math.sin(98*t+3*Math.sin(14*t))+.095*Math.sin(624*t));
      c.beginPath();c.moveTo(x,y+.24*len);c.lineTo(x+4.5,y+.24*len);
      c.lineTo(x+4.5-incline,y-len);c.lineTo(x-incline,y-len);c.closePath();c.fill();
    }
    c.restore();
  }
  function ramp(stops){
    const result=[];
    for(let i=1;i<stops.length;i++){
      for(let j=0;j<96;j++)result.push('#'+stops[i].map((a,k)=>Math.round(a*j/96+stops[i-1][k]*(1-j/96)).toString(16).padStart(2,'0')).join(''));
    }
    return result;
  }
  ribbon(.4,ramp([[26,244,231],[34,161,248],[109,82,243],[239,86,253]]),true);
  ribbon(1.3,ramp([[255,72,190],[164,53,251],[62,93,251],[44,198,251]]),false);
}
