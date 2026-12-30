"use strict";
// Bounded uniform-cost search. Each preference applies to the incoming hop
// of that device. Match desktop.mesh.routes, including ties and battery cost.
function fieldPaths(graph,target,mode='auto',smart=true,prefs={},limit=6){
  const via=mode.startsWith('via:')?mode.slice(4):null;
  // Internet is a fallback transport. A local route is always tried first in Automatic.
  const compare=(a,b)=>Number(a.kinds[0]==='net')-Number(b.kinds[0]==='net') || a.cost-b.cost || a.route.length-b.route.length ||
    a.route.join('.').localeCompare(b.route.join('.')) || a.kinds.filter(t=>t==='ble').length-b.kinds.filter(t=>t==='ble').length;
  const queue=[{route:['A'],kinds:[],cost:0,penalty:0}],paths=[],visits=new Map();
  const outgoing={};
  for(const e of graph.edges){
    if(e.type==='net'&&(e.a!=='A'||e.b!==target||!['net','auto'].includes(mode)))continue;
    if(!e.on||!graph.nodes[e.b]?.online||!['auto',e.type].includes(prefs[e.b]||'auto'))continue;
    (outgoing[e.a]??=[]).push(e);
  }
  // A min-heap keeps previews responsive when phones report a dense graph.
  function push(item){
    let i=queue.length;
    while(i>0){
      const parent=(i-1)>>1;
      if(compare(queue[parent],item)<=0)break;
      queue[i]=queue[parent];i=parent;
    }
    queue[i]=item;
  }
  function pop(){
    const root=queue[0],last=queue.pop();
    if(queue.length){
      let i=0;
      while(2*i+1<queue.length){
        let child=2*i+1;
        if(child+1<queue.length&&compare(queue[child+1],queue[child])<0)child++;
        if(compare(last,queue[child])<=0)break;
        queue[i]=queue[child];i=child;
      }
      queue[i]=last;
    }
    return root;
  }
  while(queue.length&&paths.length<limit){
    const {route,kinds,cost,penalty}=pop(),u=route.at(-1);
    if(u===target){
      if(!via||route.length>2)paths.push({route,kinds,cost,penalty});
      continue;
    }
    const key=u+':'+kinds.length;
    if(kinds.length>=8||(mode==='direct'&&kinds.length)||visits.get(key)>=6)continue;
    visits.set(key,(visits.get(key)||0)+1);
    const b=graph.nodes[u]?.battery,extra=smart&&b!=null?(b<15?9:b<30?4:0):0;
    for(const e of outgoing[u]||[]){
      if(route.includes(e.b)||(via&&u==='A'&&e.b!==via))continue;
      if(['wifi','ble','net'].includes(mode)&&mode!==e.type)continue;
      push({route:route.concat(e.b),kinds:kinds.concat(e.type),cost:cost+e.cost+extra,penalty:penalty+extra});
    }
  }
  return paths.sort(compare);
}
if(typeof module!=='undefined')module.exports=fieldPaths;
if(typeof document!=='undefined')startMap();

async function startMap(){
  const desktop=Boolean(await bridge());
  let real=desktop,busy=false,data,timer,auto=false,last=null,receipts=[],note='',lastText='';
  let signals=null,closeVoice=null;
  let showAll=false,preview={},mail=null,draftText={};
  let laptop='My laptop',prefs={},aliases={},acks={},messages=[],demoTarget='',selection='';
  const radio=k=>({net:'Internet',auto:'Automatic',ble:'Bluetooth',wifi:'Wi-Fi'})[k];
  const options=items=>items.map(([id,label])=>'<option value="'+esc(id)+'">'+esc(label)+'</option>').join('');
  const modes=()=>options([['auto','Automatic'],['ble','Bluetooth only'],['wifi','Wi-Fi only']]);
  const ids=()=>Object.keys(data.nodes);
  const label=n=>n==='A'?laptop:aliases[n]||data.nodes[n]?.name||'Device '+n.slice(-4);
  const pretty=route=>route.map(label).join(' → ');
  const getPaths=(n=$('#dest').value,mode=$('#choice').value,limit=6)=>fieldPaths(data,n,mode,$('#savePower').checked,prefs,limit);
  const blank=()=>({nodes:{},edges:[],issues:[],log:[],results:[]});
  const norm=s=>s.trim().normalize('NFKC').toLowerCase();
  function invalid(value,except){
    if(!value.trim()||value.length>24||/[\x00-\x1f\x7f]/.test(value))return 'Use a name with 1–24 characters.';
    if(['A',...ids()].some(n=>n!==except&&[label(n),data.nodes[n]?.name].some(v=>v&&norm(value)===norm(v))))
      return 'This device name already exists. Choose another name.';
    return '';
  }
  function addLog(text){data.log.unshift({time:Date.now(),text});data.log.length=Math.min(data.log.length,80)}
  function clearRoom(){
    closeVoice?.();
    signals?.clear();
    mail=null;draftText={};preview={};showAll=false;prefs={};aliases={};acks={};messages=[];last=null;receipts=[];note='';lastText='';selection='';
    data=blank();
  }
  function addDemo(name,from,kind,cost){
    const id=randomHex(4);
    data.nodes[id]={id,name,online:true,reason:'Available in simulation.',wifi:kind==='wifi',battery:82};
    data.edges.push({a:from,b:id,type:kind,cost,on:true,verified:true,reason:'Simulated connection.'});
    addLog(name+' joined through '+label(from)+' · '+radio(kind));
    return id;
  }
  function example(){
    const first=addDemo('Relay','A','ble',2);
    demoTarget=addDemo('Receiver',first,'ble',3);
    data.edges.push({a:'A',b:demoTarget,type:'ble',cost:7,on:false},{a:'A',b:demoTarget,type:'wifi',cost:1,on:false});
  }
  function setup(){
    modal('Connect devices','<ol class="instructions"><li>Run Start-Paighaam.bat on Windows. Choose My phones and name your laptop.</li><li>Choose Add device. On each phone open Paighaam Mesh, give it a unique name, enter the shared code and tap Join room. Keep the room active. The code works the same whichever device generated it.</li><li>Click Scan. Select the receiver and a route. Auto-refresh collects phone replies.</li><li>For different networks, enable Internet relay on each device and use one shared 32-character room key. Choose Automatic. If a connection drops, keep the room active so Saved drafts can retry.</li></ol>');
  }
  function addDevice(){
    if(real){
      const code=$('#pin');
      if(!/^\d{8}$/.test(code.value)){
        clearRoom();code.value=String(10000000+crypto.getRandomValues(new Uint32Array(1))[0]%90000000);render();
      }
      modal('Add a phone','<p>Open Paighaam Mesh on another phone. Give it a unique name and use this room code.</p><h2 class="joinCode">'+code.value+'</h2><p>Choose Automatic, Bluetooth or Wi-Fi, then tap <b>Join room</b>. For different networks, also enable Internet relay and enter the same key before joining. Keep the room active.</p><button id="joinScan" class="primary">Scan for devices</button>');
      $('#joinScan').onclick=()=>{popup.close();dispatch('scan')};
      return;
    }
    modal('Add device','<form id="newNode"><label>Device name<input id="newName" maxlength="24" required></label><label>Connect through<select id="parent">'+options(['A',...ids()].map(n=>[n,label(n)]))+'</select></label><div class="two"><label>Connection<select id="kind">'+modes()+'</select></label><label>Weight<input type="number" id="cost" min="1" max="99" required value="2"></label></div><p id="addError" class="negative" role="alert"></p><button class="primary">Add device</button></form>');
    $('#kind').options[0].remove();
    $('#newNode').onsubmit=e=>{
      e.preventDefault();
      const value=$('#newName').value.trim(),error=invalid(value);
      if(error||ids().length>=24){$('#addError').textContent=error||'Room full (24 phones).';return}
      const id=addDemo(value,$('#parent').value,$('#kind').value,Number($('#cost').value));
      popup.close();selection=id;$('#choice').value='auto';render();
    };
  }
  function inspect(n){
    const item=data.nodes[n];
    modal(n==='A'?'Name your laptop':label(n),'<form id="renameForm"><label>'+(real&&item?'Local nickname':'Device name')+'<input id="alias" maxlength="24" required></label>'+
      (item?'<p>'+esc(item.reason)+'</p>'+(real?'<p>Phone name · '+esc(item.name)+'<br>Device ID · '+esc(n)+'<br>To change the shared name, leave the room on this phone, edit its name and rejoin.</p>':''):'')+
      '<p class="negative" id="nameError" role="alert"></p><button class="primary">Save name</button></form>'+
      (item&&!real?'<label class="mt">Disconnect reason<select id="why"><option>Manually paused</option><option>Battery empty</option><option>Bluetooth disabled</option><option>Out of range</option></select></label><button class="btn" id="connectionSwitch">'+(item.online?'Disconnect':'Reconnect')+'</button>':''));
    $('#alias').value=label(n);
    $('#renameForm').onsubmit=e=>{
      e.preventDefault();
      const v=$('#alias').value.trim(),error=invalid(v,n);
      if(error){$('#nameError').textContent=error;return}
      if(n==='A'){
        laptop=v;try{localStorage.setItem('paighaam.laptop',v)}catch{}
        $('#laptop').textContent=v;
      }else if(real){
        if(v===item.name)delete aliases[n];else aliases[n]=v;
      }else item.name=v;
      popup.close();render();
    };
    if(item&&!real)$('#connectionSwitch').onclick=()=>{
      item.online=!item.online;item.reason=item.online?'Reconnected.':$('#why').value;
      addLog(label(n)+' · '+item.reason);popup.close();render();
    };
  }
  function layout(){
    signals?.resizer.disconnect();signals=null;
    clearTimeout(timer);auto=false;clearRoom();
    try{laptop=localStorage.getItem('paighaam.laptop')||laptop}catch{}
    if(!real)example();
    toolbar('<button class="btn" id="setup">'+icon('book')+'Setup</button>');
    $('#setup').onclick=setup;
    root.innerHTML=`<div class="between modebar"><div class="switcher"><button id="example" aria-pressed="${!real}">Simulation</button><button id="devices" aria-pressed="${real}">My phones</button></div>${real?'<button class="primary" id="voiceCalls">Voice calls</button>':''}<span id="connection">${real?'Python connected · waiting for scan':'Practice network · simulated messages'}</span></div>
      <div class="card searchbar"><button class="btn" id="laptop" title="Rename this laptop"></button><button class="primary" id="addDevice">+ Add device</button>
      ${real?`<label>Room code<input id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="8 shared digits"></label>
        <label>Phone IP · optional<input id="hint" maxlength="15" placeholder="Optional IPv4"></label>
        <button id="scan" class="primary">${icon('radio')} Scan</button>
        <label class="check"><input id="autoScan" type="checkbox" checked> Auto-refresh</label>`:''}
      </div><section id="problems" role="status" hidden></section>
      ${real?'<section class="card internet"><label class="check"><input id="testLocal" type="checkbox"> Offline test</label><label class="check"><input id="online" type="checkbox"> Internet relay</label><span id="netState">Different networks · requires a shared room key</span><details id="keys"><summary>Room key</summary><label>Same private key on every device<input type="password" maxlength="32" id="key" autocomplete="off" placeholder="32 hexadecimal digits"></label><div class="line"><button class="textBtn" id="gen">Generate</button><button class="textBtn" id="show">Show</button><button class="textBtn" id="copyKey">Copy key</button></div><p>Generate once and share privately. To restore protected drafts use the same code and key. Local rooms can leave this blank.</p></details></section>':''}
      <div id="scanHint" role="status" hidden></div><div id="failedLinks" hidden></div><div class="fieldLayout"><section class="mapCard">
        <div class="world fieldSky"><canvas class="night"></canvas><div id="circuit"></div><span id="fieldBadge"></span><button class="btn" id="linkView" hidden>Show all links</button><div class="keyLinks">${icon('bt')} Bluetooth ${icon('wifi')} Wi-Fi</div></div>
        <div class="between mapHeader"><div><small id="routeLabel">Selected route</small><h2 id="chosen"></h2></div><button class="textBtn" id="compare">Compare paths ${icon('arrow')}</button></div>
        <div id="rationale"></div><div id="topologyCount" role="status" aria-live="polite"></div>
      </section>
      <section class="card sendBox"><h2>${icon('send')} Dispatch</h2>
        <label class="mt">Destination<select id="dest"></select></label>
        <label class="mt">Route<select id="choice"></select></label>
        <label class="check mt"><input id="savePower" type="checkbox" checked> Protect low batteries</label>
        <label class="mt">Message<textarea id="letter" rows="2" maxlength="240" placeholder="Write a message…"></textarea></label>
        <div class="line mt"><button class="primary" id="sendNow">${icon('send')} Send</button><button class="btn negative" id="sos">${icon('bolt')} SOS drill</button></div>
        <p id="dispatchStatus" aria-live="polite"></p><div id="packetDetail" aria-live="polite"></div><div id="receipts"></div>
      </section></div>
      ${real?'':`<div class="card demoControls mt"><div class="between"><h2>${icon('sliders')} Try a change</h2><button class="textBtn" id="reset">Reset demo</button></div><div class="line mt" id="toggles"></div><div class="line phoneControls" id="links"></div></div>`}
      <section class="card mt" id="drafts" hidden></section>
      <section id="signalsPanel" class="card mt" hidden><div class="between"><label class="check"><input id="useHotspot" type="checkbox"> My laptop is joined to a hotspot</label></div><div id="roomSignals"></div></section>
      <section class="card mt"><div class="between"><h2>Messages</h2><button id="clearChat" class="textBtn">Clear messages</button></div><div id="chat" aria-live="polite"></div></section>
      <div class="pair mt"><section class="card"><div class="between"><h2>${icon('pulse')} Device status</h2><select aria-label="Set transport for all devices" id="batch"><option value="">Set for all…</option>${modes()}</select></div><p class="help">Choose a local link for each device. Leave it on Automatic to allow internet fallback.</p><div id="phones"></div></section>
        <section class="card"><div class="between"><h2>${icon('history')} Connection log</h2><button class="textBtn" id="saveLog">Save log</button></div><div id="checks"></div><div class="scrollList" id="changes"></div></section></div>`;
    if(real){
      $('#voiceCalls').onclick=()=>{
        const pin=$('#pin').value,online=$('#online').checked&&!$('#testLocal').checked;
        if(!mail||!/^\d{8}$/.test(pin))return toast("Enter the room details and press Scan first.");
        if(closeVoice)return;
        const dialog=document.createElement('dialog');
        dialog.setAttribute('aria-label','Voice calls');
        dialog.className='voiceDialog';
        document.body.append(dialog);dialog.showModal();
        const config={me:mail.me,seed:mail.room,name:laptop,online};
        closeVoice=window.openVoice(dialog,config,data=>{
          if(!dialog.open||online!==($('#online').checked&&!$('#testLocal').checked))
            throw Error('Room changed');
          return online?postAPI('relay',data):postAPI('voice',{pin,data});
        },()=>{closeVoice=null;dialog.close();dialog.remove()});
        dialog.oncancel=e=>{e.preventDefault();closeVoice?.()};
      };
      $('#signalsPanel').hidden=false;
      signals=new RoomSignals($('#roomSignals'));
      $('#useHotspot').onchange=()=>{
        const wifi=signals.series.get('wifi');
        if(wifi){wifi.title=$('#useHotspot').checked?'Laptop · Hotspot Wi-Fi':'Laptop · Wi-Fi';signals.refresh()}
      };
      $('#testLocal').onchange=()=>{
        if($('#testLocal').checked)$('#online').checked=false;
        $('#online').onchange();
      };
    }
    $('#example').onclick=()=>{if(real&&!busy){real=false;layout()}};
    $('#devices').onclick=()=>{if(busy)return;if(!desktop)return setup();if(!real){real=true;layout()}};
    $('#compare').onclick=compare;
    $('#linkView').onclick=()=>{showAll=!showAll;draw()};
    $('#clearChat').onclick=()=>{
      if(mail)mail.update(doc=>{doc.sent=[];doc.seen=doc.seen.map(({id,source})=>({id,source}))});
      messages=[];receipts=[];lastText='';render();
    };
    $('#laptop').textContent=laptop;
    $('#laptop').onclick=()=>inspect('A');
    $('#addDevice').onclick=addDevice;
    $('#batch').onchange=e=>{
      if(!e.target.value)return;
      for(const id of ids())prefs[id]=e.target.value;
      e.target.value='';render();
    };
    $('#dest').onchange=()=>{selection=$('#dest').value;$('#choice').value='auto';render()};
    $('#choice').onchange=$('#savePower').onchange=render;
    $('#sendNow').onclick=()=>dispatch('send');
    $('#sos').onclick=()=>{
      const count=Object.keys(data.nodes).filter(n=>getPaths(n,'auto').length).length;
      modal('Send an SOS drill?',`<p>Send the current message as an SOS to ${real?'locally reachable phones (Bluetooth or Wi-Fi only)':'every reachable simulated phone'} using automatic routing. The last map shows ${count} reachable. This does not contact emergency services.</p><button class="primary" id="yesSOS">Send SOS drill</button>`);
      $('#yesSOS').onclick=()=>{popup.close();dispatch('sos')};
    };
    $('#saveLog').onclick=()=>download('Paighaam-connection-log.json',JSON.stringify({source:real?'phones':'simulation',events:data.log},null,2),'application/json');
    if(real){
      $('#key').oninput=()=>{clearRoom();auto=false;clearTimeout(timer);render()};
      $('#online').onchange=()=>{
        if($('#online').checked)$('#keys').open=true;
        $('#netState').textContent=$('#testLocal').checked?'Offline test · Internet relay blocked. Scan to refresh local links.':$('#online').checked?'Enter the shared key and scan':'Relay off · local delivery only';
        clearRoom();auto=false;clearTimeout(timer);render();
      };
      $('#copyKey').onclick=async()=>{
        if(!/^[0-9a-f]{32}$/i.test($('#key').value))return toast('Generate or enter a valid key first.');
        try{await navigator.clipboard.writeText($('#key').value);toast('Copied. Share only with trusted devices.')}
        catch{toast('Press Show to copy the key manually.')}
      };
      $('#gen').onclick=()=>{$('#key').value=randomHex(16);$('#key').oninput();toast('Copy the key privately to receiving phones.')};
      $('#show').onclick=()=>{const el=$('#key');el.type=el.type==='password'?'text':'password';$('#show').textContent=el.type==='text'?'Hide':'Show'};
      $('#scan').onclick=()=>dispatch('scan');
      $('#autoScan').onchange=()=>{auto=$('#autoScan').checked;clearTimeout(timer);if(auto)dispatch('scan')};
      $('#pin').oninput=()=>{clearRoom();$('#hint').value='';$('#letter').value='';auto=false;clearTimeout(timer);render()};
    }else $('#reset').onclick=layout;
    if(!real)selection=demoTarget;
    render();
  }
  function compare(){
    const routes=getPaths($('#dest').value,'auto');
    modal('Compare paths','<p>Automatic tries the lowest-cost local route first. Ties favor fewer hops. Internet is a fallback when enabled.</p>'+
      (routes.map(p=>'<div class="item"><div><b>'+esc(pretty(p.route))+'</b><br><small>'+p.kinds.map(radio).join(' → ')+'</small></div><span>'+(p.cost-p.penalty)+' + '+p.penalty+' = <b>'+p.cost+'</b></span></div>').join('')||'<p>No complete route. Check each phone’s transport.</p>')+
      '<p>Wi-Fi costs 1. Bluetooth costs 1–9 based on signal. Low batteries add 4 or 9 points for a relay. The Internet score of 25 marks a fallback. Simulations use the weights you enter.</p>');
  }
  function demoControls(){
    const ble=data.edges[2],wifi=data.edges[3],relay=data.nodes[data.edges[0].b];
    $('#toggles').innerHTML=[['wifi','Laptop Wi-Fi',wifi.on],['direct','Direct Bluetooth',ble.on],['power',relay.name+' at 10%',relay.battery===10]].map(([id,name,value])=>'<button class="btn" id="'+id+'" aria-pressed="'+value+'">'+esc(name)+' · '+(value?'On':'Off')+'</button>').join('');
    $('#links').innerHTML=ids().map(n=>'<button class="btn" data-toggle="'+n+'">'+(data.nodes[n].online?'Disconnect ':'Reconnect ')+esc(label(n))+'</button>').join('');
    for(const el of all('[data-toggle]'))el.onclick=()=>{inspect(el.dataset.toggle);if(!data.nodes[el.dataset.toggle].online)$('#connectionSwitch').click()};
    for(const [id,link] of [['direct',ble],['wifi',wifi]])$('#'+id).onclick=()=>{
      link.on=!link.on;if(id==='wifi')data.nodes[demoTarget].wifi=link.on;
      addLog(radio(link.type)+' direct link '+(link.on?'enabled':'disabled'));render();
    };
    $('#power').onclick=()=>{relay.battery=relay.battery===10?83:10;addLog(relay.name+' battery · '+relay.battery+'%');render()};
  }
  function draw(){
    const area=$('#circuit');if(!area||!area.clientWidth)return;
    const peers=ids(),w=area.clientWidth;
    const cols=Math.max(2,Math.floor(w/150));
    const rows=Math.ceil(peers.length/cols),height=Math.max(370,186+rows*153);
    $('.fieldSky').style.height=height+'px';
    landscape($('.night'));
    const pos={A:[w/2,72]};
    peers.forEach((id,i)=>{
      const row=Math.floor(i/cols),count=Math.min(cols,peers.length-row*cols);
      pos[id]=[w*(i%cols+.5)/count,rows===1?height-120:220+153*row];
    });
    const best=getPaths(undefined,undefined,1)[0],path=best?.route||[];
    const dense=real&&peers.length>3;
    $('#linkView').hidden=!dense;
    $('#linkView').textContent=showAll?'Focus routes':'Show all links';
    const focused=new Set();
    for(const p of Object.values(preview)){
      if(p)p.kinds.forEach((t,i)=>focused.add([p.route[i],p.route[i+1],t].join(':')));
    }
    let wires='',devices='',badges='';
    const shown=new Set();
    const links=data.edges.map(e=>{
      const i=path.indexOf(e.a);
      return {...e,active:i>=0&&path[i+1]===e.b&&best.kinds[i]===e.type,
        good:e.on&&data.nodes[e.b]?.online&&(e.a==='A'||data.nodes[e.a]?.online)};
    }).sort((a,b)=>Number(b.active)-Number(a.active)||Number(b.good)-Number(a.good));
    for(const e of links){
      const key=[e.a,e.b].sort().join(':')+e.type;
      if(!pos[e.a]||!pos[e.b]||shown.has(key)||(!real&&!e.on))continue;
      if(dense&&!showAll&&!e.active&&!focused.has([e.a,e.b,e.type].join(':')))continue;
      shown.add(key);
      const [x,y]=pos[e.a],[xx,yy]=pos[e.b],mid=(x+xx)/2;
      const net=e.type==='net';
      const duplex=(!dense||showAll)&&links.some(l=>l.type!==e.type&&l.a===e.a&&l.b===e.b&& (real||l.on));
      const separation=duplex?(e.type==='wifi'?1:-1):0;
      const cx=mid+(net?(xx>x?1:-1)*95:y===yy?0:separation*58),cy=(y+yy)/2-(net?100:y===yy?80+separation*45:0);
      const d='M'+x+','+y+' Q'+cx+','+cy+' '+xx+','+yy;
      wires+='<path d="'+d+'" class="'+(e.active?'flow':e.good?'standby':'broken')+'"/>';
      if(e.active&&!state.lite)wires+='<path d="'+d+'" class="moving"/><circle r="4" fill="#fff"><animateMotion dur="2.4s" path="'+d+'" repeatCount="indefinite"/></circle>';
      if(peers.length<=4||e.active){
        badges+='<button title="'+esc(linkReason(e))+'" class="score '+(e.active?'ok':e.good?'dim':'negative')+'" data-line="'+data.edges.findIndex(l=>l.a===e.a&&l.b===e.b&&l.type===e.type)+'" style="left:'+((cx+mid)/2)+'px;top:'+((y+yy)/4+cy/2+12)+'px">'+icon(e.type==='net'?'radio':e.type==='wifi'?'wifi':'bt')+(e.good?e.cost:'×<span class="badgeWhy">'+codeReason(e)+'</span>')+'</button>';
      }
    }
    for(const n of ['A',...peers]){
      const [x,y]=pos[n],node=data.nodes[n],on=n==='A'||node.online;
      const role=n==='A'?'start':!on?'off':n===$('#dest').value?'end':'relay';
      const chosen=path.indexOf(n);
      const kind=n==='A'?best?.kinds[0]:chosen>0?best.kinds[chosen-1]:preview[n]?.kinds.at(-1);
      const art=MeshArt.illustration(n==='A'||node?.desktop?'Laptop':'Phone','field'+n,n==='A'?0:role==='end'?4:2,role==='end',on?(kind||'idle'):'off');
      devices+='<div class="device '+(path.includes(n)?'linked ':'')+role+'" style="left:'+x+'px;top:'+y+'px;--delay:0s"><div class="pod">'+art+'</div>'+
        '<button data-phone="'+n+'" class="nameplate" title="'+esc(label(n))+'"><strong>'+esc(label(n))+'</strong></button></div>';
    }
    area.innerHTML='<svg class="cables" aria-hidden="true">'+wires+'</svg>'+badges+devices;
    for(const el of all('[data-phone]'))el.onclick=()=>inspect(el.dataset.phone);
    for(const el of all('[data-line]'))el.onclick=()=>{
      const e=data.edges[+el.dataset.line];
      modal(radio(e.type)+' link','<p>'+esc(pretty([e.a,e.b]))+'</p><p>'+esc(linkReason(e))+'</p>');
    };
  }
  function codeReason(e){
    const reason=e.reason||'';
    for(const [pattern,short] of [[/timed out/i,'Timeout'],[/paused/i,'Paused'],[/power|is off/i,'Off'],[/permission|denied/i,'Permission'],
      [/duplicate/i,'Duplicate'],[/refused/i,'Refused'],[/advertisement|beacon/i,'No signal'],[/key|rejected/i,'Rejected'],[/service/i,'Service'],[/receipt/i,'No receipt']]){
      if(pattern.test(reason))return short;
    }
    return 'No reply';
  }
  function linkReason(e){
    const off=[e.a,e.b].find(n=>n!=='A'&&!data.nodes[n]?.online);
    if(off&&!real)return data.nodes[off].reason;
    const stats=[e.type==='ble'&&e.held&&e.rssi==null?'RSSI unavailable · conservative weight 9':'',e.rssi!=null?e.rssi+' dBm · weight '+e.cost:'',e.held?'GATT open':'',e.ms!=null?e.ms+' ms':''].filter(Boolean);
    return [e.reason||(e.on?'Available':'Unavailable'),...stats].join(' · ');
  }
  function render(){
    const dest=$('#dest'),choice=$('#choice'),mode=choice.value||'auto';
    const peers=ids();
    dest.innerHTML=options(peers.map(id=>[id,label(id)+(data.nodes[id].online?'':' · offline')]))||'<option value="">Add a device</option>';
    dest.value=peers.includes(selection)?selection:(peers.find(id=>data.nodes[id].online)||peers[0]||'');
    const n=dest.value;
    if(n)selection=n;
    const items=[['auto','Automatic'],['direct','Direct only'],['ble','Bluetooth only'],['wifi','Wi-Fi only']];
    if(real&&$('#online').checked)items.push(['net','Internet only']);
    for(const id of peers){
      if(id===n)continue;
      const value='via:'+id,allowed=getPaths(n,value,1).length>0;
      if(allowed||value===mode)items.push([value,'Via '+label(id)+(allowed?'':' · unavailable')]);
    }
    choice.innerHTML=options(items);choice.value=items.some(i=>i[0]===mode)?mode:'auto';
    const routes=getPaths(),p=routes[0];
    preview=Object.fromEntries(peers.map(id=>[id,getPaths(id,'auto',1)[0]]));
    const reachable=peers.filter(id=>preview[id]),count=reachable.length;
    const links=data.edges.filter(e=>e.on&&data.nodes[e.b]?.online&&(e.a==='A'||data.nodes[e.a]?.online));
    $('.keyLinks').innerHTML=icon('bt')+' Bluetooth '+icon('wifi')+' Wi-Fi'+(real&&$('#online').checked?' '+icon('radio')+' Internet':'');
    $('#fieldBadge').textContent=real?(busy?'Checking…':data.scanned?'Live map':'Waiting'):'Simulation';
    const linkCount=new Set(links.map(e=>[e.a,e.b].sort().join(':')+e.type)).size;
    $('#topologyCount').textContent=count+' of '+peers.length+' devices reachable with your choices · '+linkCount+' active or reported links';
    $('#connection').textContent=real?(busy?'Contacting devices…':data.scanned?'Last scan · '+timeOf(data.scanned):'Ready to add phones'):'Practice network';
    const hint=$('#scanHint');
    hint.hidden=!real;
    if(real){
      const state=busy?'Checking devices…':!data.scanned?'Enter the room code and press Scan.':
        auto?'Auto-refresh is on. Keep this tab visible for phone replies.':'Auto-refresh is off. Press Scan to collect replies and check links.';
      hint.textContent=state+' '+(!count&&data.scanned?'No confirmed route. Check Devices on each phone. Open Connection log below for the latest result.':
        'The code identifies a room. Each line represents a link observed by a device.');
    }
    $('#chosen').textContent=p?pretty(p.route):n?'No route to '+label(n):'Add your first phone';
    $('#chosen').className=p?'ok':n?'warn':'';
    $('#rationale').textContent=p?p.kinds.map(radio).join(' → ')+' · '+p.cost+' points'+(p.penalty?' including '+p.penalty+' battery points':''):
      !n?'Choose Add device to get started.':!data.nodes[n]?.online?data.nodes[n].reason:
        'Your selected route is unavailable. Check the connection choices below or select Automatic.';
    $('#phones').innerHTML=peers.map(id=>{
      const o=data.nodes[id],available=reachable.includes(id);
      const direct=data.edges.filter(e=>e.a==='A'&&e.b===id);
      const failures=direct.filter(e=>!e.on).map(e=>radio(e.type)+' · '+linkReason(e));
      const status=available?preview[id].kinds.map(radio).join(' → ')+' · '+o.reason:
        o.online?'No path matches the selected connections.':o.reason;
      const nearby=links.filter(e=>e.a===id).map(e=>label(e.b)+' ('+radio(e.type)+')');
      const strength=direct.filter(e=>e.rssi!=null).map(e=>'Bluetooth '+e.rssi+' dBm · weight '+e.cost+(e.held?' · GATT open':''));
      if(o.wifiDbm!=null)strength.push((o.hotspot?'Hotspot ':'Wi-Fi ')+o.wifiDbm+' dBm');
      const why=[status,...strength,...failures.filter(x=>!x.endsWith(o.reason)),
        nearby.length?'Nearby · '+nearby.join(', ')+'.':'',o.lastSeen?'Last seen '+timeOf(o.lastSeen):''].join(' ');
      return '<div class="peerCard"><button class="item full phoneRow" data-row="'+id+'"><span><strong>'+esc(label(id))+'</strong><small>'+esc(why)+'</small></span><strong class="'+(available?'ok':'negative')+'">'+(available?o.battery==null?'Online':o.battery+'%':o.conflict?'Rename':o.paused?'Paused':'Unavailable')+'</strong></button>'+
        '<select aria-label="Connection for '+esc(label(id))+'" data-pref="'+id+'">'+modes()+'</select></div>';
    }).join('')||'<p>Join a room on your phone, then scan.</p>';
    for(const b of all('[data-row]'))b.onclick=()=>inspect(b.dataset.row);
    for(const el of all('[data-pref]')){
      const id=el.dataset.pref;el.value=prefs[id]||'auto';
      el.onchange=()=>{prefs[id]=el.value;render()};
    }
    $('#checks').innerHTML=real?data.edges.map(e=>'<div class="linkCheck"><strong class="'+(e.on?e.verified?'ok':'warn':'negative')+'">'+radio(e.type)+' · '+esc(pretty([e.a,e.b]))+'</strong><br>'+esc(linkReason(e))+'</div>').join(''):'';
    $('#changes').innerHTML=trail(data.log,100);
    $('#problems').hidden=!data.issues.length;
    $('#problems').textContent=data.issues.join(' · ');
    $('#dispatchStatus').textContent=note||(real?'Only a destination receipt confirms delivery.':'Simulated deliveries stay in this tab.');
    $('#chat').innerHTML=messages.map(m=>'<article class="'+(m.inbound?'incoming':'outgoing')+'"><small>'+esc(m.by)+' · '+timeOf(m.time)+'</small><div>'+esc(m.text)+'</div><small>'+esc(m.detail)+'</small></article>').join('')||
      '<p>'+(real?'Enable Auto-refresh to collect replies while this tab is visible, or click Scan.':'Send a simulated message to see its route here.')+'</p>';
    $('#packetDetail').textContent=receipts.length?lastText:'';
    $('#receipts').innerHTML=receipts.map(r=>'<div class="receipt '+(r.ok?'ok':'negative')+'"><b>'+esc(r.ok?r.display:label(r.target)+' · Unconfirmed')+'</b><small>'+esc(r.ok?(real?'Confirmed':'Simulated')+' · '+r.id.slice(-6)+' · '+r.kinds.map(radio).join(' → '):r.reason)+'</small></div>').join('');
    if(!real)demoControls();
    draw();
    for(const el of all('#addDevice,#laptop,#batch,[data-pref],[data-phone],[data-row],#scan,#pin,#hint,#key,#gen,#dest,#choice,#savePower,#example,#devices,#compare,#sos,#sendNow'))el.disabled=busy;
    for(const el of all('#online,#testLocal,#copyKey,#clearChat'))el.disabled=busy;
    if(real)$('#online').disabled=busy||$('#testLocal').checked;
    const failed=data.edges.filter(e=>!e.on);
    $('#failedLinks').hidden=!real||!failed.length;
    $('#failedLinks').innerHTML=failed.map(e=>'<div><b>× '+esc(radio(e.type))+' · '+esc(pretty([e.a,e.b]))+'</b> '+esc(linkReason(e))+'</div>').join('');
    outbox();
    $('#sendNow').disabled=busy||(!real&&!p)||!n;
    $('#sendNow').textContent=real&&!p?'Save draft & retry':'Send';
    $('#sos').disabled=busy||!count||(real&&!data.edges.some(e=>e.a==='A'&&e.type!=='net'&&e.on));
  }
  function tracked(d){
    const r=d.receipt,ms=Math.max(0,r.at-d.created);
    return r.route.join(' → ')+' · '+r.kinds.join(' → ')+'\nSent '+timeOf(d.created)+' · Confirmed '+timeOf(r.at)+' · '+
      (ms<1000?ms+' ms':(ms/1000).toFixed(1)+' s')+'\nReceipt '+d.id;
  }
  function sent(results,text,draft=null){
    receipts=results.map(r=>({...r,display:r.ok?pretty(r.route):''}));
    lastText=text;
    for(const r of receipts){
      const detail=draft?.receipt?tracked(draft):r.ok?r.display+' · '+(real?'Confirmed':'Simulated'):'Unconfirmed · '+label(r.target)+' · '+r.reason;
      messages.unshift({by:laptop,time:Date.now(),text,detail});
      if(real)record('live',r.ok?'ok':'offline',detail+' · '+r.id.slice(-6),null,r.ok?r.route.map(label):[]);
      else addLog(detail+' · '+text);
    }
    messages.length=Math.min(60,messages.length);
    const count=results.filter(r=>r.ok).length;
    if(count&&count===results.length)last=null;
    note=results.length?count+' of '+results.length+(real?' confirmed.':' simulated.'):'No reachable phone.';
  }
  async function openMail(pin,key){
    if(mail)return;
    mail=await DeskMail.open(pin,key);
    const saved=mail.saved;
    for(const d of saved.out)draftText[d.id]=await mail.openText(d.wire,d.id);
    for(const d of saved.sent||[]){
      messages.unshift({by:d.receipt.route[0],text:await mail.openText(d.wire,d.id),detail:tracked(d),time:d.receipt.at});
    }
    for(const m of saved.seen.slice(-35)){
      if(m.text==null)continue;
      messages.unshift({by:m.by,text:await mail.openText(m.text,m.id),detail:m.detail,time:m.time,inbound:true});
    }
    messages.sort((a,b)=>b.time-a.time);messages.length=Math.min(60,messages.length);
  }
  async function receive(m){
    const by=m.by||label(m.source);
    const detail=(m.online?by+' → Internet relay → '+laptop+' · Internet':pretty(m.route)+' · '+(m.kinds||[]).map(radio).join(' → '))+' · Received · '+m.id;
    try{
      const text=await mail.openText(m.text,m.id),time=Date.now();
      if(mail.remember({...m,by,detail,time})){
        messages.unshift({by,text,detail,time,inbound:true});
        messages.length=Math.min(60,messages.length);
        toast('Message received from '+by);
        record('live','ok','Received from '+by+' · '+m.id.slice(-6),null,[by,laptop]);
      }
      return true;
    }catch{data.issues.push('Check storage and the shared key for '+by+'.');return false}
  }
  async function local(msg){
    const result=await postAPI('mesh',msg);
    data=result;
    signals?.scan(data,label,$('#useHotspot').checked);
    for(const n of ids())if(aliases[n]&&invalid(aliases[n],n))delete aliases[n];
    const fresh={};
    for(const m of data.incoming||[]){
      if(acks[m.source]!==m.id&&await receive(m))acks[m.source]=fresh[m.source]=m.id;
    }
    if(Object.keys(fresh).length){
      try{
        const ack=await postAPI('mesh',{action:'ack',desk:mail.me,pin:msg.pin,laptop,acks:fresh});
        if(ack.confirmed.length!==Object.keys(fresh).length)throw Error();
      }catch{data.issues.push('Message received. The next scan will retry the receipt.')}
    }
    return result.results;
  }
  function showContacts(peers){
    const doc=mail.update(doc=>{
      for(const n of ids())if(data.nodes[n].online)doc.contacts[n]=data.nodes[n].name;
      for(const [id,name] of Object.entries(peers))doc.contacts[id]=name;
      for(const d of doc.out)doc.contacts[d.dest]??=d.name;
      return doc;
    });
    if(Object.keys(peers).length){
      data.issues=data.issues.filter(s=>!s.startsWith('No phones responded.'));
      if(!data.issues.length&&note==='Check connection details below.')note='Scan complete.';
    }
    for(const [id,name] of Object.entries(doc.contacts)){
      if(!/^[a-f0-9]{8}$/.test(id))continue;
      data.nodes[id]??={id,name,online:false,reason:'Last known device. Drafts retry when a route returns.'};
    }
    const localTargets=new Set(data.edges.filter(e=>e.on&&e.type!=='net').map(e=>e.b));
    for(const edge of data.edges){
      if(edge.type==='net'&&!peers[edge.b]&&!localTargets.has(edge.b))
        Object.assign(data.nodes[edge.b],{online:false,reason:'Internet presence expired. Waiting for a new report.'});
    }
    data.edges=data.edges.filter(e=>e.type!=='net');
    for(const [id,name] of Object.entries(peers)){
      const node=data.nodes[id];
      if(!node||node.paused||node.conflict)continue;
      if(mail.desktops.has(id))node.desktop=true;
      if(norm(name)===norm(laptop)||Object.entries(peers).some(([other,n])=>other!==id&&norm(name)===norm(n))){
        data.issues.push('Duplicate name · '+name+'. Rename one device. Check the ID before sending.');
        if(!node.online)node.name=name+' · '+id.slice(-4);
      }
      if(!node.online)Object.assign(node,{online:true,reason:'Internet relay · waiting for a delivery receipt.'});
      data.edges.push({a:'A',b:id,type:'net',on:true,verified:false,cost:25,reason:'Internet presence only. Direct and nearby routes are tried first.'});
    }
  }
  function outbox(){
    const panel=$('#drafts');
    if(!panel)return;
    const pending=mail?.saved.out||[];
    panel.hidden=!pending.length;
    panel.innerHTML='<div class="between"><h2>Saved drafts</h2><span class="warn">'+pending.length+' pending</span></div>'+
      '<p class="help">Retries keep the original recipient and route. Keep this tab open with Auto-refresh on, or press Scan. Stopping retries cannot recall messages in transit.</p>'+
      pending.map(d=>'<article class="queued"><div><b>'+esc(d.name)+'</b> · '+esc(d.via)+' · '+timeOf(d.created)+'<p>'+esc(draftText[d.id]||'Saved message')+'</p></div><button class="btn" data-cancel="'+esc(d.id)+'">Stop retries</button></article>').join('');
    for(const el of all('[data-cancel]')){
      el.disabled=busy;
      el.onclick=()=>{
        const item=pending.find(d=>d.id===el.dataset.cancel);
        if(item){mail.finish(item.id,item.dest);delete draftText[item.id];note='Stopped retries for '+item.name;render()}
      };
    }
  }
  async function drain(base,online){
    const due=[],first=new Set();
    const saved=mail.read().out;
    const localGraph=()=>({...data,edges:data.edges.filter(e=>e.type!=='net')});
    for(const d of saved){
      if(first.has(d.dest))continue;
      first.add(d.dest);
      const via=d.mode;
      const allowNet=online && ['auto','net'].includes(via) && (d.prefs[d.dest]||'auto')==='auto';
      if(via!=='net' && fieldPaths(localGraph(),d.dest,via,d.smart,d.prefs,1).length){
        try{
          const results=await local({...base,action:'send',id:d.id,dest:d.dest,mode:via,
            text:d.wire,prefs:d.prefs,smart:d.smart});
          if(results[0]?.ok){
            const record=mail.finish(d.id,d.dest,{at:Date.now(),route:results[0].route.map(label),kinds:results[0].kinds.map(radio)});
            if(record)sent(results,draftText[d.id]||await mail.openText(d.wire,d.id),record);
            delete draftText[d.id];continue;
          }
        }catch(e){data.issues.push(e.message)}
      }
      if(allowNet)due.push(d);
    }
    let peers={};
    if(online){
      try{
        const delivered=async d=>{
          const text=draftText[d.id]||await mail.openText(d.wire,d.id);
          data.nodes[d.dest]??={name:d.name,id:d.dest,online:false,reason:'Delivery confirmed.'};
          sent([{target:d.dest,id:d.id,ok:true,route:['A',d.dest],kinds:['net']}],text,d);
          delete draftText[d.id];
        };
        const sync=q=>mail.sync(laptop,q,async payload=>{
          if($('#testLocal').checked)throw Error('Offline test is enabled.');
          const start=performance.now();
          const response=await postAPI('relay',payload);
          signals.relay(Math.round(performance.now()-start));
          return response;
        },receive,delivered);
        const rotate=due.length?Math.floor(Date.now()/6000)%due.length:0;
        peers=await sync(due.slice(rotate).concat(due.slice(0,rotate)));
        if(mail.acks.size)peers=await sync([]);
        $('#netState').textContent='Internet relay available · '+Object.keys(peers).length+' other devices';
      }catch(e){
        signals.relay(null);
        $('#netState').textContent='Relay unavailable · retrying on Scan';
        data.issues.push(e.message);
      }
    }
    showContacts(peers);
    if(mail.saved.out.length)note='Saved in Drafts · waiting for a destination receipt.';
  }
  async function dispatch(action){
    if(busy)return;
    const text=$('#letter').value.trim(),body=(action==='sos'?'SOS DRILL · ':'')+text;
    if(action!=='scan'&&!text)return toast('Type a message first.');
    if(!real){
      const targets=action==='sos'?ids().filter(id=>getPaths(id,'auto').length):[$('#dest').value];
      const id=randomHex(8);
      sent(targets.map(target=>{
        const p=action==='sos'?getPaths(target,'auto')[0]:getPaths()[0];
        return {id,target,ok:!!p,...p,reason:'No complete route.'};
      }),body);
      return render();
    }
    clearTimeout(timer);
    const pin=$('#pin').value,ip=$('#hint').value.trim(),key=$('#key').value.trim();
    const online=$('#online').checked&&!$('#testLocal').checked;
    if(!/^[0-9]{8}$/.test(pin)){auto=false;$('#autoScan').checked=false;return toast('Enter all eight room digits.')}
    if((online||key)&&!/^[0-9a-f]{32}$/i.test(key)){
      $('#keys').open=true;$('#key').focus();return toast('Enter or generate the same 32-character key on each device.');
    }
    auto=$('#autoScan').checked;
    const mode=$('#choice').value, dest=$('#dest').value;
    const msg={action,pin,ip,laptop,acks,prefs,mode:mode==='net'?'auto':mode,dest,smart:$('#savePower').checked};
    busy=true;note=action==='scan'?'Scanning nearby devices…':'Waiting for a receipt…';
    if(action!=='scan')receipts=[];
    render();
    try{
      await openMail(pin,key);
      msg.desk=mail.me;
      if(action!=='scan'){
        if(new TextEncoder().encode(body).length>(key?146:240))throw Error('Shorten your message. The byte limit includes the SOS label.');
        if(!key&&body.startsWith('pae1.'))throw Error('This prefix is reserved for encrypted text.');
        msg.id=randomHex(8);
        msg.text=key?await protect(body,msg.id,key):body;
      }
      if(action==='send'){
        if(!dest)throw Error('Choose a recipient first.');
        mail.save({id:msg.id,dest,name:label(dest),mode,via:$('#choice').selectedOptions[0].textContent,
          wire:msg.text,created:Date.now(),prefs:{...prefs},smart:msg.smart});
        draftText[msg.id]=body;
        if(text===$('#letter').value.trim())$('#letter').value='';
        outbox();
      }else if(action==='sos'){
        sent(await local(msg),body);
      }else{
        try{
          await local(msg);note=data.issues.length?'Check connection details below.':'Scan complete.';
        }catch(e){
          if(/already in progress/i.test(e.message))throw e;
          data=blank();data.issues.push(e.message);note=e.message;
        }
      }
      await drain(msg,online);
    }catch(e){
      note=e.message;addLog('Request failed · '+e.message);
    }finally{
      busy=false;render();
      if(auto&&!document.hidden)timer=setTimeout(()=>dispatch('scan'),6500);
    }
  }
  layout();
  new ResizeObserver(draw).observe(root);
  window.addEventListener('motionchange',draw);
  document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(auto&&!document.hidden)dispatch('scan')});
}
