"use strict";
(()=>{
 const T=Topology, M=MeshArt, panel=$('#popup');
 const scenes={mesh:'Mesh network',relay:'Relay triangle',two:'Build your own'};
 let model=state.canvas||T.sample(), route, algorithm='dijkstra', zoom=1, pan={x:0,y:0};
 let show, moving=null, drag=null, lesson=0, lastLayout='', picture=null, frame=0;
 state.canvas=model;
 state.undo.canvas??=[];
 const byId=id=>model.nodes.find(n=>n.id===id);
 const link=(a,b)=>model.edges.find(e=>E.pair(a,b)===E.pair(e.a,e.b));
 const name=n=>n.name+' '+n.id;
 const choices=(value,none=false)=> (none?'<option value="">No connection yet</option>':'')+
   model.nodes.map(n=>`<option value="${n.id}" ${value===n.id?'selected':''}>${esc(name(n))}${n.on?'':' (offline)'}</option>`).join('');
 const rgb=n=>M.palette[n.tint][0];
 const swatch=n=>`<span class="miniGlyph" style="--tint:${rgb(n)}">${icon(n.type.toLowerCase())}</span>`;
 const chip=n=>`<b class="keycap" style="--tint:${rgb(n)}">${n.id}</b>`;
 const tool=(id,ico,text)=>`<button type="button" id="${id}" title="${text}" aria-label="${text}">${icon(ico)}</button>`;
 const sceneBox=()=>`<button id="scenario" title="Change example network">${scenes[model.scenario]}${icon('down')}</button>`;
 root.innerHTML=`<div id="editor">
  <div id="stage">
   <div id="space"><div class="mist"></div><canvas id="curtains"></canvas><div class="streaks" aria-hidden="true"><i></i><i></i><i></i></div><canvas id="stars"></canvas><div id="dust" aria-hidden="true"></div></div>
   <div class="sceneTop">
    <div class="sceneTitle"><div id="sceneName"></div><div id="counts"></div></div>
    <div class="sceneActions">${tool('saved','bookmark','Saved networks')}<button class="btn" id="connect" aria-label="Connect" title="Connect devices">${icon('link')}Connect</button><button id="newDevice" aria-label="Add device" title="Add device" class="primary">${icon('plus')}Add device</button></div>
   </div>
   <div id="miniBar" hidden><strong id="miniTitle"></strong><button id="quickRun" class="primary"></button>${tool('quickStep','next','Forward one step')}</div>
   <div id="sceneBadge" hidden></div>
   <div id="viewport" aria-label="Draggable network. Select a device or a link weight to edit it.">
    <div id="camera"><svg id="lines" aria-hidden="true"></svg><div id="weights"></div><div id="hosts"></div>
    <div id="comparisonDots"></div><div id="flight" hidden>${icon('send')}</div></div>
   </div>
   <div class="canvasFloor">
    <div id="viewTools">${tool('zoomOut','minus','Zoom out')}<button id="scale" title="Reset zoom">100%</button>${tool('zoomIn','plus','Zoom in')}<span></span>${tool('fitView','fit','Fit to view')}</div>
    <div id="modeDock" role="group" aria-label="Simulator view"></div>
    <div id="historyTools">${tool('undoCanvas','undo','Undo last change')}${tool('resetCanvas','reset','Reset network')}</div>

   </div>
   <div id="lessonCard" hidden></div>
   <div id="feedback" hidden role="status"></div>
  </div>
  <div id="consoleBar"><button id="eventsBtn" title="View simulation log">${icon('terminal')}<strong>Event log</strong><span id="lastAction" aria-live="polite"></span>${icon('down')}</button>
  <button id="modeNote" title="View details" hidden></button><button id="settingsBar" hidden>Details ${icon('down')}</button>
  <button id="lessonBtn">${icon('book')}<span>Guided build</span></button></div>
 </div>
 <div id="inspector"><div id="deck" hidden></div>
   <div class="routeSection">
   <div class="between"><h2>${icon('route')}Route planner</h2>${tool('explain','info','Explain this route')}</div>
   <div id="endpoints"></div>
   <div class="readRoute">
    <div class="between"><span>Shortest path</span><button id="method" aria-label="Choose routing algorithm">Dijkstra ${icon('down')}</button></div>
    <div id="pathChips"></div><div id="figures"></div>
   </div>
   <div class="sendGroup"><button id="dispatch" class="primary">${icon('send')}Send packet</button><button id="speed" title="Change playback speed" class="pace" aria-label="Packet speed">1×</button></div>
   </div>
   <div class="deviceSection">
    <div class="between"><h2>${icon('devices')}Devices <span id="total"></span></h2><button id="viewLinks" class="textBtn">${icon('link')}Links</button></div>
    <div id="deviceList"></div>
    <button id="arenaLink" class="btn full">${icon('chart')}Analyze network</button>
   </div>
 </div>`;
 const board=$('#viewport'),camera=$('#camera');
 $('#dust').innerHTML=Array.from({length:35},(_,i)=>`<i style="left:${(i*37+9)%100}%;top:${(i*i*3+11)%100}%;animation-delay:-${i*.71}s"></i>`).join('');
 function info(text,important=false){
   const el=$('#feedback');clearTimeout(info.timer);
   el.textContent=text;el.hidden=false;el.classList.toggle('notice',important);
   info.timer=setTimeout(()=>el.hidden=true,3000);
 }
 function logLine(){
   const event=state.events.find(e=>e.key==='canvas');
   $('#lastAction').textContent=event?timeOf(event.time)+' · '+event.text:'Click a link weight to edit it, or drag a device.';
 }
 function setZoom(z,reset=false){
   zoom=Math.min(2,Math.max(.65,Math.round(z*20)/20));
   if(reset)pan={x:0,y:0};
   const limitX=board.clientWidth*Math.max(0,(zoom-1)*.5+.07);
   const limitY=board.clientHeight*Math.max(0,(zoom-1)*.5+.07);
   pan.x=Math.min(limitX,Math.max(-limitX,pan.x));
   pan.y=Math.min(limitY,Math.max(-limitY,pan.y));
   board.style.touchAction=zoom>1?'none':'';
   camera.style.transform=`translate(${pan.x}px,${pan.y}px) scale(${zoom})`;
   $('#scale').textContent=Math.round(zoom*100)+'%';
   $('#zoomIn').disabled=zoom>=2;$('#zoomOut').disabled=zoom<=.65;
 }
 function result(){return E.shortest(E.near(model),model.start,model.end,algorithm==='bellman')}
 function changed(description,fn,saveUndo=true){
   if(show.locked())show.edit();
   const before=route?.path.join('')||'';
   if(saveUndo)undoPush('canvas');
   try{fn()}catch(err){if(saveUndo)state.undo.canvas.pop();throw err}
   state.canvas=model;
   const after=result(),next=after.path.join('');
   const reroute=before&&next&&before!==next;
   if(reroute)state.stats.reroutes++;
   const suffix=reroute?' · Rerouted via '+via(after.path):!next?' · No route':!before?' · Route restored':'';
   if(moving){
     if(moving.to!==model.end||moving.from!==model.start){
       cancelFlight();info('Endpoints changed. Packet canceled.',true);
     }else if(!next){cancelFlight();info('Route lost. Packet stopped.',true)}
     else if(before!==next){moving.started=performance.now();info('Rerouting packet via '+via(after.path))}
   }
   record('canvas',next?'change':'offline',description+suffix,model,after.path);
   render();
 }
 function refreshScene(){
   const shown=show?.view()?.display||model;
   $('#sceneName').innerHTML=sceneBox();
   $('#scenario').onclick=()=>{
     modal('Example networks',Object.entries(scenes).map(([id,label],i)=>`<button class="item full newExample" data-scene="${id}">${icon(['mesh','radio','build'][i])}<span>${label}<small>${['Seven devices with alternate paths','Two hops or one direct link','Two devices ready to connect'][i]}</small></span>${model.scenario===id?icon('check'):''}</button>`).join('')+'<p>You can undo a network change.</p>');
     all('[data-scene]').forEach(b=>b.onclick=()=>{panel.close();openScene(b.dataset.scene)});
   };
   const online=shown.nodes.filter(n=>n.on).length;
   const live=new Set(shown.nodes.filter(n=>n.on).map(n=>n.id));
   const count=shown.edges.filter(e=>e.on&&live.has(e.a)&&live.has(e.b)).length;
   $('#counts').innerHTML=`<i class="${!route.path.length?'disconnected':''}"></i>${online} online <span>·</span> ${count} active link${count===1?'':'s'}`;
   $('#newDevice').disabled=!T.available(model);
   $('#undoCanvas').disabled=!state.undo.canvas.length;
 }
 function planner(){
   const endpoint=(key,label)=>`<label>${label}<select id="${key}" aria-label="${label}">${choices(model[key])}</select></label>`;
   $('#endpoints').innerHTML=endpoint('start','From')+tool('swap','swap','Swap endpoints')+endpoint('end','To');
   for(const key of ['start','end']){
     $('#'+key).onchange=e=>{
       const target=e.target.value,other=key==='start'?'end':'start';
       changed('Selected '+(key==='start'?'source ':'destination ')+target,()=>{
          if(target===model[other])model[other]=model[key];
          model[key]=target;
       });
     };
   }
   $('#swap').onclick=()=>changed('Swapped endpoints',()=>[model.start,model.end]=[model.end,model.start]);
   const p=route.path;
   $('#pathChips').innerHTML=p.length?p.map((id,i)=>(i?`<span class="connector"><small>${link(p[i-1],id).delay}</small></span>`:'')+chip(byId(id))).join(''):`<span class="noPath">${[model.start,model.end].filter(id=>!byId(id).on).map(id=>id+' is offline').join(' · ')||'No route. Connect the devices.'}</span>`;
   $('#figures').innerHTML=`<div>${icon('stack')}Total weight <b>${route.delay??'—'}</b></div><span></span><div>${icon('hops')}Hops <b>${p.length?p.length-1:'—'}</b></div>`;
   $('#dispatch').disabled=!!moving||!p.length;
   $('#dispatch').innerHTML=icon('send')+(moving?'Sending…':'Send packet');
 }
 function deviceList(){
  $('#total').textContent=model.nodes.length;
  $('#deviceList').innerHTML=model.nodes.map(n=>{
    const role=n.id===model.start?'Source':n.id===model.end?'Target':'';
    const reason=!n.on?n.why||'Manually disconnected':!model.edges.some(e=>e.on&&[e.a,e.b].includes(n.id)&&byId(e.a).on&&byId(e.b).on)?'No active links':'';
    return `<div class="deviceRow ${n.on?'':'dimmed'}" style="--tint:${rgb(n)}">
     <button class="hostEdit" data-edit="${n.id}" aria-label="Edit ${esc(name(n))}">${swatch(n)}<span>${esc(name(n))}${reason?'<small>'+esc(reason)+'</small>':''}</span>
     ${role?'<em>'+role+'</em>':''}</button>
     <button class="powerToggle" role="switch" aria-checked="${n.on}" aria-label="${n.on?'Disconnect':'Reconnect'} ${n.id}" title="${n.on?'Disconnect':'Reconnect'} ${esc(name(n))}" data-power="${n.id}"></button>
    </div>`;
  }).join('');
  all('[data-edit]').forEach(b=>b.onclick=()=>deviceDialog(byId(b.dataset.edit)));
  all('[data-power]').forEach(b=>b.onclick=()=>toggle(byId(b.dataset.power)));
 }
 function toggle(n,reason='Manually disconnected'){
   const next=!n.on;
   changed(n.id+(next?' reconnected':' offline · '+reason),()=>{n.on=next;n.why=next?'':reason});
   if(!moving)info(n.id+(next?' reconnected':' disconnected')+' · '+via(route.path),!route.path.length);
 }
 function render(){
  route=result();show.rebuild();refreshScene();planner();deviceList();logLine();draw();lessonView();
 }
 function openScene(scene){
   lesson=0;cancelFlight();show.edit();setZoom(1,true);
   changed(scenes[scene]+' loaded',()=>model=T.sample(scene));
 }
 function draw(positionsOnly=false){
   const w=board.clientWidth,h=board.clientHeight;
   if(!w||!h)return;
   const projection=show.view();
   const shown=projection?.display||model;
   const path=projection?.path||route.path;
   const secondary=new Set(Experiments.links(projection?.alternate||[]));
   const updates=new Set((projection?.step?.improved||[]).map(v=>E.pair(projection.step.node,v)));
   const narrow=w<555;
   const unit=Math.min(w/(narrow?4.7:8.2),h/(narrow?5.85:4.65),148)*Math.min(1,Math.sqrt(8/model.nodes.length));
   camera.style.setProperty('--unit',Math.max(44,unit)+'px');
   const left=Math.max(46,unit*.57),top=Math.max(50,unit*.77),bottom=Math.max(45,unit*.49);
   const points={};
   for(const n of model.nodes){
    points[n.id]={x:Math.max(left,Math.min(w-left,n.x*w/100)),y:Math.max(top,Math.min(h-bottom,n.y*h/100))};
   }
   picture={points,w,h,curves:{}};
   const active=new Set(Experiments.links(path));
   const taken=Object.values(points).map(({x,y})=>({x,y:y-unit*.11,w:unit*.49+8,h:unit*.52+8}));
   if(narrow){
     // Reserve the area below every display for its name tag on small screens.
     for(const {x,y} of Object.values(points))taken.push({x,y:y+.32*unit+11,w:37,h:12});
   }
   const wires=[],weights=[];
   function weightPoint(a,b,curve){
     const x=b.x-a.x,y=b.y-a.y,length=Math.hypot(x,y)||1;
     let best,score=1e9;
     for(const normal of [0,22,-22,40,-40]){
       for(const t of [.5,.43,.57,.36,.64,.29,.71]){
         const pos=curve.at(t),px=pos.x-y/length*normal,py=pos.y+x/length*normal;
         let cost=Math.abs(normal)+Math.abs(t-.5)*50;
         if(px<22||py<18||px>w-22||py>h-18)cost+=1000;
         for(const box of taken){
           const dx=box.w+(narrow?12:15)-Math.abs(box.x-px),dy=box.h+(narrow?12:14)-Math.abs(box.y-py);
           if(dx>0&&dy>0)cost+=90+Math.min(dx,dy);
         }
         if(cost<score){score=cost;best={x:px,y:py,t,normal}}
       }
     }
     taken.push({...best,w:18,h:15});return best;
   }
   const online=new Set(shown.nodes.filter(n=>n.on).map(n=>n.id));
   for(const e of shown.edges){
     const k=E.pair(e.a,e.b),hot=active.has(k),on=e.on&&online.has(e.a)&&online.has(e.b);
     const reverse=hot?path.indexOf(e.b)<path.indexOf(e.a):secondary.has(k)&&projection.alternate.indexOf(e.b)<projection.alternate.indexOf(e.a);
     const a=points[reverse?e.b:e.a],b=points[reverse?e.a:e.b];
     const curve=T.curve(a,b,points,unit,w,h);
     curve.from=reverse?e.b:e.a;picture.curves[k]=curve;
     const m=weightPoint(a,b,curve);
     const d=`M${a.x} ${a.y} Q${curve.x} ${curve.y} ${b.x} ${b.y}`;
     const style=hot?'currentLine':secondary.has(k)?'alternateLine':updates.has(k)?'frontierLine':on?'availableLine':'disabledLine';
     const source=`<path d="${d}" class="${style}"/>`;
     if(hot)wires.push(`<path d="${d}" class="lightLine"/>${source}<path d="${d}" pathLength="100" class="sparkLine" style="animation-delay:-${path.indexOf(reverse?e.b:e.a)*.52}s"/>`);
     else if(secondary.has(k)||updates.has(k))wires.push(source);
     else wires.unshift(source);
     if(hot&&secondary.has(k))wires.push(`<path d="${d}" class="sharedLine"/>`);
     if(m.normal)wires.push(`<path d="M${m.x} ${m.y}L${curve.at(m.t).x} ${curve.at(m.t).y}" class="leader"/>`);
     weights.push(`<button class="edgeWeight ${hot?'hot':secondary.has(k)?'alternate':updates.has(k)?'update':on?'':'cut'}" aria-label="Edit ${k} weight ${e.delay}" title="${k} · ${on?'Edit weight':'Link inactive'}" data-edge="${k}" style="left:${m.x}px;top:${m.y}px">${e.delay}</button>`);
   }
   $('#lines').innerHTML=wires.join('');$('#weights').innerHTML=weights.join('');
   if(!positionsOnly){
    $('#hosts').innerHTML=shown.nodes.map((n,i)=>`<button class="host ${n.on?'':'shut'} ${path.includes(n.id)?'chosenHost':''}" aria-label="Inspect ${esc(name(n))}" data-node="${n.id}" style="--tint:${rgb(n)};--shift:-${i*.89}s;--order:${i}">
      <span class="beacon"></span><span class="nodeCost" hidden></span>${M.illustration(n.type,n.id,n.tint,n.x>52)}
      <span class="hostName">${chip(n)}<span>${esc(n.name)}</span></span>
     </button>`).join('');
   }
   for(const el of all('[data-node]')){
     const p=points[el.dataset.node];el.style.left=p.x+'px';el.style.top=p.y+'px';
   }
   show.afterDraw();
 }
 function cancelFlight(){$('#speed').disabled=false;cancelAnimationFrame(frame);moving=null;$('#flight').hidden=true}
 function send(){
   if(moving||!route.path.length||show.view())return;
   moving={started:performance.now(),pace:show.speed(),from:model.start,to:model.end,id:'P'+String(++state.seq).padStart(3,'0')};
   $('#speed').disabled=true;
   state.stats.sent++;record('canvas','change',moving.id+' sent · '+via(route.path),model,route.path);logLine();planner();lessonView();
   function step(time){
     if(!moving)return;
     const total=route.path.length-1;
     const ratio=state.lite?1:Math.min(1,Math.max(0,(time-moving.started)/(Math.min(6.5,total)*880/moving.pace)));
     const hop=Math.min(total-1,Math.floor(ratio*total)),p=ratio*total-hop;
     const arc=picture.curves[E.pair(route.path[hop],route.path[hop+1])];
     const a=arc.at(p),b=arc.at(p+.001);
     const el=$('#flight');
     el.hidden=false;
     el.style.transform=`translate(${a.x}px,${a.y}px) translate(-50%,-50%) rotate(${Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI+45}deg)`;
     if(ratio<1){frame=requestAnimationFrame(step);return}
     const msg=moving;cancelFlight();
     state.stats.delivered++;state.stats.totalDelay+=route.delay;
     state.received.unshift({...msg,key:'canvas',time:Date.now(),text:'Test packet',path:route.path,delay:route.delay});
     if(state.received.length>512)state.received.pop();
     record('canvas','ok',msg.id+' delivered · '+via(route.path)+' · Weight '+route.delay,model,route.path);
     info('Packet delivered to '+name(byId(msg.to))+' · '+sizeLabel(total));
     $('#hosts [data-node="'+msg.to+'"]').classList.add('arrived');
     if(lesson===4)lesson=5;lessonView();planner();logLine();
   }
   frame=requestAnimationFrame(step);
 }

 function weightInput(value=1){
   return `<label>Link weight<input id="weightField" type="number" required min="1" max="999" step="1" inputmode="numeric" value="${value}"></label>`;
 }
 function form(title,content,label,submit,extra=''){
   modal(title,`<form id="editForm">${content}<div class="negative" id="formError" role="alert"></div><div class="formActions"><button class="primary" type="submit">${label}</button>${extra}</div></form>`);
   $('#editForm').onsubmit=e=>{
     e.preventDefault();
     try{submit();panel.close()}catch(err){$('#formError').textContent=err.message}
   };
 }
 function deviceDialog(n=null){
   const id=n?.id||T.available(model);if(!id)return;
   const endpoints=[model.start,model.end];
   const role=endpoints.includes(id);
   const connected=model.edges.filter(e=>e.a===id||e.b===id);
   const type=n?.type||'Phone';
   const types=M.types.map(t=>`<label class="typeOpt"><input type="radio" name="deviceType" value="${t}" ${type===t?'checked':''}>${icon(t.toLowerCase())}${t}</label>`).join('');
   const fields=`<div class="typeOptions">${types}</div><label>Device name<input id="hostNameInput" value="${esc(n?.name||'')}" placeholder="${type}" maxlength="22"></label>`;
   const detail=n?`<div class="between changeState"><span>${n.on?'Online':esc(n.why||'Disconnected')} · ${connected.length} links</span><button type="button" id="changePower" class="btn">${icon('power')}${n.on?'Disconnect':'Reconnect'} ${id}</button></div>
    ${n.on?'<label>Reason if disconnected<select id="outage"><option>Manually disconnected</option><option>Bluetooth disabled</option><option>Battery empty</option><option>Moved out of range</option><option>Wi-Fi disabled</option></select></label>':''}
    <div class="line" id="localLinks">${connected.map(e=>`<button type="button" class="btn" data-local="${E.pair(e.a,e.b)}">${E.pair(e.a,e.b)} · ${e.delay}</button>`).join('')}<button type="button" id="moreLink" class="btn">${icon('plus')}Link</button></div>`:
    `<div class="two"><label>Connect to<select id="peer">${choices(model.start,true)}</select></label>${weightInput()}</div><p id="summaryNote"></p>`;
   form(n?'Device '+id:'Add device '+id,fields+detail,n?'Save changes':'Add device',()=>{
     const kind=$('input[name="deviceType"]:checked').value,label=$('#hostNameInput').value.trim()||kind;
     if(n)changed('Updated device '+id,()=>Object.assign(n,{type:kind,name:label}));
     else{
       const peer=$('#peer').value,w=Number($('#weightField').value);
       changed('Added '+label+' '+id+(peer?' · '+id+'–'+peer+' weight '+w:''),()=>T.add(model,kind,label,peer,w,board.clientWidth/board.clientHeight));
       setZoom(1,true);info(id+' added'+(peer?' and linked to '+peer:' · Choose Connect to give it a link'));
     }
   },n&&!role?'<button class="btn negative" id="deleteNode" type="button">Remove device</button>':'');
   all('[name="deviceType"]').forEach(b=>b.onchange=()=>{
     const field=$('#hostNameInput');field.placeholder=b.value;
     if(M.types.includes(field.value))field.value='';
   });
   if(!n){
     const preview=()=>{
       const peer=$('#peer').value;
       $('#weightField').disabled=!peer;
       $('#summaryNote').textContent=peer?'New link '+id+' ↔ '+peer+' · Weight '+($('#weightField').value||'…')+'. Lower weights are preferred.':'This device will start without a link.';
     };
     $('#peer').onchange=preview;$('#weightField').oninput=preview;preview();
   }else{
     $('#changePower').onclick=()=>{toggle(n,$('#outage')?.value);panel.close()};
     if(!role)$('#deleteNode').onclick=()=>{changed('Removed '+id,()=>T.remove(model,id));panel.close()};
     $('#moreLink').onclick=()=>linkDialog(null,n.id);
     all('[data-local]').forEach(b=>b.onclick=()=>linkDialog(b.dataset.local));
   }
 }
 function linkDialog(key=null,first=model.start){
   const e=key?link(...key.split('-')):null;
   const a=e?.a||first;
   const b=e?.b||(lesson===1&&a==='H'?'A':lesson===2&&byId('H')?'G':model.nodes.find(n=>n.id!==a&&!link(a,n.id))?.id||model.end);
   const endpoints=`<div class="two"><label>From device<select id="edgeFrom" ${e?'disabled':''}>${choices(a)}</select></label>
    <label>To device<select id="edgeTo" ${e?'disabled':''}>${choices(b)}</select></label></div>`;
   const more=e?`<button class="btn" id="cut" type="button">${e.on?'Disable':'Restore'} link</button>
     <button type="button" id="deleteLink" class="square negative" aria-label="Remove link" title="Remove link">${icon('trash')}</button>`:'';
   form(e?'Edit link '+e.a+' ↔ '+e.b:'Connect devices',endpoints+weightInput(e?.delay||1)+'<p id="weightPreview"></p>',e?'Save weight':'Connect',()=>{
     const from=$('#edgeFrom').value,to=$('#edgeTo').value,w=Number($('#weightField').value);
     if(e)changed('Changed '+e.a+'–'+e.b+' weight from '+e.delay+' to '+w,()=>{e.cost=e.delay=w});
     else changed('Connected '+from+'–'+to+' · Weight '+w,()=>T.join(model,from,to,w));
     info('Link '+from+' ↔ '+to+' · Weight '+w);
   },more);
   if(e){
     $('#cut').onclick=()=>{changed(key+(e.on?' disabled':' restored'),()=>e.on=!e.on);panel.close()};
     $('#deleteLink').onclick=()=>{changed('Removed link '+key,()=>model.edges=model.edges.filter(l=>l!==e));panel.close()};
     $('#weightField').focus();$('#weightField').select();
   }
   function preview(){
     const from=$('#edgeFrom').value,to=$('#edgeTo').value,w=Number($('#weightField').value),target=$('#weightPreview');
     const clone=copy(model);$('#formError').textContent='';
     if(!Number.isInteger(w)||w<1||w>999){target.textContent='Enter a whole number from 1 to 999.';return}
     try{
       if(e)clone.edges[model.edges.indexOf(e)].delay=w;
       else T.join(clone,from,to,w);
       const projected=E.shortest(E.near(clone),clone.start,clone.end,algorithm==='bellman');
       target.textContent=(e&&!e.on?'Link disabled. ':!byId(from).on||!byId(to).on?'A device is offline. ':'')+
       'Route preview · '+via(projected.path)+(projected.path.length?' · Total weight '+projected.delay:'');
     }catch(err){target.textContent=err.message}
   }
   $('#edgeFrom').onchange=$('#edgeTo').onchange=$('#weightField').oninput=preview;preview();
 }
 function listEdges(){
   modal('Network links',`<p>Choose a link to edit its weight, disable it or remove it.</p><div class="linkList">${model.edges.map(e=>`<button class="item full" data-modify="${E.pair(e.a,e.b)}">${chip(byId(e.a))} ${icon('link')} ${chip(byId(e.b))}<span>${!e.on?'Disabled':!(byId(e.a).on&&byId(e.b).on)?'Offline':'Weight'} · ${e.delay}</span>${icon('pencil')}</button>`).join('')}</div><button id="another" class="primary mt">${icon('plus')}Connect devices</button>`);
   all('[data-modify]').forEach(b=>b.onclick=()=>linkDialog(b.dataset.modify));$('#another').onclick=()=>linkDialog();
 }
 function explain(){
   const path=route.path;
   const sum=path.slice(1).map((id,i)=>link(path[i],id).delay).join(' + ');
   modal('Why this route?',`<p>${via(path)}</p>${path.length?'<h2>'+sum+' = '+route.delay+'</h2><p>The lowest sum of active link weights wins. A weight here represents one simulated millisecond per unit. Packet motion is slowed down for the demo.</p>':'<p>No enabled path connects the two endpoints. Check the device switches and the list of links.</p>'}
   <ol>${route.steps.map(s=>'<li>'+esc(s)+'</li>').join('')}</ol><button class="btn" id="audit">${icon('chart')}Analyze network</button>`);
   $('#audit').onclick=analyze;
 }
 function analyze(){undoPush('lab');state.lab=copy(model);save();location.href='algorithms.html'}
 function lessonView(){
   const box=$('#lessonCard');box.hidden=!lesson;
   if(!lesson)return;
   const h=byId('H'),match=(a,b,w)=>link(a,b)?.on&&link(a,b)?.delay===w;
   if(lesson!==5){
     lesson=!h||!match('A','H',1)?1:!match('H','G',2)?2:h.on?3:4;
   }
   const prompt=['',h?'Set A–H to weight 1.':'Add phone H. Connect it to A with weight 1.','Connect H to G with weight 2. Watch the new shortcut.','Turn off H to restore the longer path.','Send a packet through the backup route.','Delivered! You built a shortcut and rerouted around a failure.'][lesson];
   const action=['',h?'Edit link':'Add device','Connect','Disconnect H','Send packet','Finish'][lesson];
   box.innerHTML=`<div><b>Guided build · ${Math.min(4,lesson)} of 4</b><span>${prompt}</span></div><button class="btn" id="perform">${action}</button>${tool('endLesson','close','End guided build')}`;
   $('#perform').disabled=lesson===4&&!!moving;
   $('#perform').onclick=()=>{
     if(lesson===1){if(!h)return deviceDialog();return linkDialog(link('A','H')?'A-H':null,'H')}
     if(lesson===2)return linkDialog(link('H','G')?'G-H':null,'H');
     if(lesson===3)return toggle(h);
     if(lesson===4)return send();
     lesson=0;lessonView();
   };
   $('#endLesson').onclick=()=>{lesson=0;lessonView()};
 }
 $('#lessonBtn').onclick=()=>{
   if(lesson){lesson=0;lessonView();return}
   modal('Guided build','<p>Start with the seven-device mesh. Add a shortcut, set two link weights and watch a packet reroute when a phone goes offline.</p><p>The example replaces your current canvas. Use Undo to step back through your edits.</p><button class="primary mt" id="beginBuild">Start guided build</button>');
   $('#beginBuild').onclick=()=>{panel.close();openScene('mesh');lesson=1;lessonView()};
 };
 $('#connect').onclick=()=>linkDialog(null,lesson===2?'H':model.start);
 $('#newDevice').onclick=()=>deviceDialog();
 $('#weights').onclick=e=>{if(show.locked())return show.faultHint();const b=e.target.closest('[data-edge]');if(b)linkDialog(b.dataset.edge)};
 $('#dispatch').onclick=send;
 $('#viewLinks').onclick=listEdges;
 $('#arenaLink').onclick=analyze;
 $('#explain').onclick=explain;
 $('#method').onclick=()=>{
   modal('Routing algorithm',['Dijkstra','Bellman–Ford'].map((name,i)=>`<button class="item full newExample" data-method="${i?'bellman':'dijkstra'}">${icon('route')}<span>${name}<small>${i?'Relax all links in repeated rounds.':'Visit the closest unsettled device first.'}</small></span>${(algorithm==='bellman')===!!i?icon('check'):''}</button>`).join(''));
   all('[data-method]').forEach(b=>b.onclick=()=>{
     panel.close();algorithm=b.dataset.method;
     $('#method').innerHTML=(algorithm==='bellman'?'Bellman–Ford':'Dijkstra')+icon('down');
     changed('Algorithm changed to '+$('#method').textContent,()=>{},false);
   });
 };
 $('#eventsBtn').onclick=()=>{
   modal('Simulator events',`<div class="scrollList">${trail(state.events.filter(e=>e.key==='canvas'),100)}</div><a class="btn mt" href="activity.html">${icon('history')}Activity &amp; replay</a>`);
 };
 $('#undoCanvas').onclick=()=>{
   if(!state.undo.canvas.length)return;
   lesson=0;changed('Last edit undone',()=>{undo('canvas');model=state.canvas},false);
 };
 $('#resetCanvas').onclick=()=>openScene(model.scenario);
 $('#zoomIn').onclick=()=>setZoom(zoom+.15);
 $('#zoomOut').onclick=()=>setZoom(zoom-.15);
 $('#fitView').onclick=$('#scale').onclick=()=>setZoom(1,true);
 board.onpointerdown=e=>{
    if(e.button!==0||drag||e.target.closest('[data-edge]'))return;
    const el=e.target.closest('[data-node]'),n=el&&byId(el.dataset.node);if(n&&show.locked())return;
    if(!n&&zoom<=1)return;
    drag={el,n,x:e.clientX,y:e.clientY,x0:n?n.x:pan.x,y0:n?n.y:pan.y,id:e.pointerId};
    (el||board).setPointerCapture(e.pointerId);
 };
 board.onpointermove=e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const {n,x,y,x0,y0}=drag,dx=e.clientX-x,dy=e.clientY-y;
   if(!drag.did&&Math.hypot(dx,dy)<5)return;
   if(!drag.did&&n){drag.prev=copy(model);drag.el.classList.add('dragged')}
   drag.did=true;
   if(!n){pan={x:x0+dx,y:y0+dy};setZoom(zoom);return}
   n.x=Math.max(6,Math.min(94,x0+dx*100/board.clientWidth/zoom));
   n.y=Math.max(7,Math.min(93,y0+dy*100/board.clientHeight/zoom));
   if(!drag.frame)drag.frame=requestAnimationFrame(()=>{if(drag){drag.frame=0;draw(true)}});
 };
 board.onpointercancel=board.onpointerup=e=>{
   if(!drag||e.pointerId!==drag.id)return;
   const {n,did,prev,el}=drag;cancelAnimationFrame(drag.frame);drag=null;
   if(!n||!did)return;
   el.classList.remove('dragged');el.dataset.suppress='1';
   setTimeout(()=>delete el.dataset.suppress,250);
   const packed=model.nodes.some(p=>p!==n&&Math.hypot((p.x-n.x)*board.clientWidth/100,(p.y-n.y)*board.clientHeight/100)<Math.min(72,board.clientWidth/6));
   if(e.type==='pointercancel'||packed){Object.assign(n,prev.nodes.find(p=>p.id===n.id));if(packed)info('Leave space between devices.',true)}
   else{state.undo.canvas.push(prev);if(state.undo.canvas.length>24)state.undo.canvas.shift();save()}
   draw(true);refreshScene();
 };
 $('#hosts').onclick=e=>{
   const el=e.target.closest('[data-node]');
   if(el&&!el.dataset.suppress){if(show.locked())return show.faultHint();deviceDialog(byId(el.dataset.node))}
 };
 function resize(){
   const size=[board.clientWidth,board.clientHeight].join('/');
   if(lastLayout===size)return;lastLayout=size;
   landscape($('#stars'));drawSky($('#curtains'));setZoom(zoom);draw();
 }
 show=presentation({
   read:()=>({model,route}),picture:()=>picture,bellman:()=>algorithm==='bellman',
   paint:()=>{refreshScene();draw()},busy:()=>!!moving,notify:info,
   chip:id=>chip(byId(id)),endLesson:()=>{lesson=0;lessonView();$('#feedback').hidden=true}
 });
 $('#settingsBar').onclick=()=>$('#modeNote').click();
 $('#saved').onclick=()=>networkShelf(model,g=>{
   cancelFlight();show.edit();lesson=0;setZoom(1,true);
   changed('Loaded saved network',()=>model=g);
 });
 $('#stage').classList.add('boot');
 const finishEntry=()=>$('#stage').classList.remove('boot');
 setTimeout(finishEntry,1650);
 document.addEventListener('pointerdown',finishEntry,{once:true});
 render();save();resize();
 new ResizeObserver(resize).observe(board);
})();
