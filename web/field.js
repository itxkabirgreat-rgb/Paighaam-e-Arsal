"use strict";
// The browser previews the same paths as the desktop engine. Only a validated
// desktop response can mark a physical send as confirmed.
function fieldPaths(graph,target,mode='auto',smart=true){
  const paths=[];
  function visit(route,kinds,cost,penalty){
    const u=route.at(-1),node=graph.nodes[u];
    if(u===target){
      if(mode!=='via'||(route.length>2&&route[1]==='B'&&kinds[0]==='ble'))
        paths.push({route,kinds,cost,penalty});
      return;
    }
    if(mode==='direct'&&route.length>1)return;
    const charge=node?.battery;
    const extra=smart&&charge!=null?(charge<15?9:charge<30?4:0):0;
    for(const e of graph.edges){
      if(e.a!==u||!e.on||route.includes(e.b)||!graph.nodes[e.b]?.online)continue;
      if(mode==='via'&&u==='A'&&(e.b!=='B'||e.type!=='ble'))continue;
      if(mode==='ble'&&e.type!=='ble')continue;
      visit(route+e.b,[...kinds,e.type],cost+e.cost+extra,penalty+extra);
    }
  }
  visit('A',[],0,0);
  return paths.sort((a,b)=>a.cost-b.cost||a.route.length-b.route.length||a.route.localeCompare(b.route)||b.kinds.join().localeCompare(a.kinds.join()));
}
if(typeof module!=='undefined')module.exports=fieldPaths;
if(typeof document!=='undefined')startMap();

async function startMap(){
  const desktop=Boolean(await bridge());
  let real=desktop,busy=false,data=null,timer,auto=false,last=null,receipts=[],note='';
  const example=()=>({nodes:{
    B:{id:'B',battery:83,online:true,wifi:false,reason:'Bluetooth relay ready.'},
    C:{id:'C',battery:68,online:true,wifi:true,reason:'Wi-Fi connected. Bluetooth available.'}
  },edges:[{a:'A',b:'B',type:'ble',cost:2,on:true},{a:'B',b:'C',type:'ble',cost:3,on:true},
    {a:'A',b:'C',type:'ble',cost:7,on:false},{a:'A',b:'C',type:'wifi',cost:1,on:false}],
    log:[{time:Date.now(),text:'Laptop Wi-Fi off · B can reach C over Bluetooth.'}],issues:[],results:[]});
  const blank=()=>({nodes:Object.fromEntries([...'BC'].map(id=>[id,{id,online:false,reason:'Awaiting the first scan.'}])),edges:[],log:[],issues:[],results:[]});
  const pretty=r=>[...r].join(' → ');
  const radio=k=>k==='ble'?'Bluetooth':'Wi-Fi';
  const getPaths=()=>fieldPaths(data,$('#dest').value,$('#choice').value,$('#savePower').checked);
  function addLog(text){data.log.unshift({time:Date.now(),text});data.log.length=Math.min(data.log.length,80)}
  function setup(){
    modal('Connect the laptop and phones',`<ol class="instructions">
    <li>Extract the Phase 2 ZIP on Windows and run <b>Start-Paighaam.bat</b>. Open <b>Device map</b> in the local window.</li>
    <li>Install <b>Paighaam Mesh</b> on both Android phones. Turn Bluetooth on everywhere. Keep both apps open.</li>
    <li>On phone C choose <b>C</b>, leave the optional text key blank, and tap <b>Start mesh</b>. Allow nearby devices.</li>
    <li>On B choose <b>B</b>, enter C’s eight digits and tap <b>Start mesh</b>. Keep B’s Wi-Fi off. Wait until B lists C.</li>
    <li>Enter the same digits on the laptop and click <b>Scan</b>. Choose <b>Via B</b> to force two Bluetooth hops. Send a test and compare the last six ID characters on C.</li>
    <li>Choose <b>Automatic</b> for the lowest score. Join C’s private Wi-Fi on A to test direct LAN. Use the optional IP if discovery is blocked.</li></ol>
    <p>Keep your laptop online for a video call. Via B still forces Bluetooth. This is a classroom drill. SOS only contacts reachable phones running this app.</p>`)
  }
  function layout(){
    clearTimeout(timer);auto=false;last=null;receipts=[];note='';
    data=real?blank():example();
    toolbar('<button class="btn" id="setup">'+icon('book')+'Setup</button>');
    $('#setup').onclick=setup;
    root.innerHTML=`<div class="between modebar"><div class="switcher"><button id="example" aria-pressed="${!real}">Simulation</button><button id="devices" aria-pressed="${real}">My phones</button></div><span id="connection">${real?'Python connected · waiting for scan':'Practice network · simulated messages'}</span></div>
      ${real?`<div class="card searchbar"><label>Room code<input id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="8 digits from C"></label>
        <label>C’s LAN IP · optional<input id="hint" maxlength="15" placeholder="C’s Wi-Fi IP"></label>
        <button id="scan" class="primary">${icon('radio')} Scan</button>
        <label class="check"><input id="autoScan" type="checkbox"> Auto-refresh</label></div>`:''}
      <section id="problems" role="status" hidden></section>
      <div class="fieldLayout"><section class="mapCard">
        <div class="world fieldSky"><canvas class="night"></canvas><div id="circuit"></div><span id="fieldBadge"></span><div class="keyLinks">${icon('bt')} Bluetooth ${icon('wifi')} Wi-Fi</div></div>
        <div class="between mapHeader"><div><small id="routeLabel">Selected route</small><h2 id="chosen"></h2></div><button class="textBtn" id="compare">Compare paths ${icon('arrow')}</button></div>
        <div id="rationale"></div>
      </section>
      <section class="card sendBox"><h2>${icon('send')} Dispatch</h2>
        <div class="two mt"><label>Destination<select id="dest">${[...'BCDE'].map(n=>'<option value="'+n+'" '+(n==='C'?'selected':'')+'>Phone '+n+'</option>').join('')}</select></label>
        <label>Route<select id="choice"><option value="auto">Automatic</option><option value="via">Via B</option><option value="direct">Direct only</option><option value="ble">Bluetooth only</option></select></label></div>
        <label class="check mt"><input id="savePower" type="checkbox" checked> Protect low batteries</label>
        <label class="mt">Test message<textarea id="letter" rows="2" maxlength="240" placeholder="Meet at the gate">Hello from A</textarea></label>
        ${real?'<details><summary>Optional text encryption</summary><label>Shared key on destination<input type="password" maxlength="32" id="key" autocomplete="off" placeholder="32 hex digits"></label><div class="line"><button class="textBtn" id="gen">Generate</button><button class="textBtn" id="show">Show</button></div><p>Leave blank for plain sample text. Set the same private key on every receiving phone before starting its mesh.</p></details>':''}
        <div class="line mt"><button class="primary" id="sendNow">${icon('send')} Send</button><button class="btn negative" id="sos">${icon('bolt')} SOS drill</button></div>
        <p id="dispatchStatus" aria-live="polite"></p><div id="receipts"></div>
      </section></div>
      ${real?'':`<div class="card demoControls mt"><div class="between"><h2>${icon('sliders')} Try a change</h2><button class="textBtn" id="reset">Reset demo</button></div><div class="line mt" id="toggles"></div><div class="line phoneControls" id="links"></div></div>`}
      <div class="pair mt"><section class="card"><div class="between"><h2>${icon('pulse')} Device status</h2><small>Tap for details</small></div><div id="phones"></div></section>
        <section class="card"><div class="between"><h2>${icon('history')} Connection log</h2><button class="textBtn" id="saveLog">Save log</button></div><div class="scrollList" id="changes"></div></section></div>`;
    $('#example').onclick=()=>{if(real&&!busy){real=false;layout()}};
    $('#devices').onclick=()=>{if(!desktop)return setup();if(!real){real=true;layout()}};
    $('#compare').onclick=compare;
    for(const id of ['dest','choice','savePower'])$('#'+id).onchange=render;
    $('#sendNow').onclick=()=>dispatch('send');
    $('#sos').onclick=()=>{
      const count=Object.keys(data.nodes).filter(n=>fieldPaths(data,n).length).length;
      modal('Send an SOS drill?',`<p>Send the current message as an SOS to ${real?'all reachable phones in this room':'every reachable simulated phone'} using automatic routing. The last map shows ${count} reachable. This does not contact emergency services.</p><button class="primary" id="yesSOS">Send SOS drill</button>`);
      $('#yesSOS').onclick=()=>{popup.close();dispatch('sos')};
    };
    $('#saveLog').onclick=()=>download('Paighaam-connection-log.json',JSON.stringify({source:real?'phones':'simulation',events:data.log},null,2),'application/json');
    if(real){
      $('#gen').onclick=()=>{$('#key').value=randomHex(16);toast('Copy the key privately to receiving phones.')};
      $('#show').onclick=()=>{const el=$('#key');el.type=el.type==='password'?'text':'password';$('#show').textContent=el.type==='text'?'Hide':'Show'};
      $('#scan').onclick=()=>dispatch('scan');
      $('#autoScan').onchange=()=>{auto=$('#autoScan').checked;clearTimeout(timer);if(auto)dispatch('scan')};
      $('#pin').oninput=()=>{data=blank();last=null;receipts=[];note='';auto=false;$('#autoScan').checked=false;clearTimeout(timer);render()};
    }else $('#reset').onclick=layout;
    render();
  }
  function compare(){
    const allRoutes=fieldPaths(data,$('#dest').value,'auto',$('#savePower').checked);
    modal('Route costs',`<p>Smaller scores win. A tie favors fewer hops. Automatic mode compares all paths. Via B requires Bluetooth for the first hop.</p>
      ${allRoutes.map(p=>'<div class="item"><div><b>'+pretty(p.route)+'</b><br><small>'+p.kinds.map(radio).join(' → ')+'</small></div><span>'+(p.cost-p.penalty)+' + '+p.penalty+' = <b>'+p.cost+'</b></span></div>').join('')||'<p>No complete route yet.</p>'}
      <p>Wi-Fi costs 1. Bluetooth costs 1–9 based on signal strength. Battery protection adds 4 for a relay below 30% or 9 below 15%. These are planning scores, not milliseconds. The receiver’s battery adds no penalty.</p>`);
  }
  function inspect(n){
    if(n==='A')return setup();
    const node=data.nodes[n],online=node?.online;
    const detail=online&&!fieldPaths(data,n).length?'No complete path from A. '+node.reason:node?.reason;
    modal('Phone '+n,`<p>${esc(detail||'No status report.')}</p>
      ${real?'<p>Last confirmation · '+(node.lastSeen?timeOf(node.lastSeen):'None')+'</p><p>Use Pause this phone in the Android app to report an intentional outage. If a phone disappears, check Bluetooth, nearby device permissions, the room code and whether both apps are still open.</p>':
        online?'<label>Reason for disconnecting<select id="why"><option>Manually paused</option><option>Battery empty</option><option>Bluetooth disabled</option><option>Moved out of range</option><option>App closed</option></select></label><button id="connectionSwitch" class="primary mt">Disconnect '+n+'</button>':'<button id="connectionSwitch" class="primary">Reconnect '+n+'</button>'}
    `);
    if(!real)$('#connectionSwitch').onclick=()=>{
      node.online=!online;node.reason=online?$('#why').value+'.':'Reconnected in the simulation.';
      addLog(n+' · '+node.reason);popup.close();render();
    };
  }
  function demoControls(){
    const direct=data.edges[2],wifi=data.edges[3],b=data.nodes.B;
    $('#toggles').innerHTML=[['wifi','Laptop Wi-Fi',wifi.on],['direct','Direct BLE',direct.on],['power','B at 10%',b.battery===10],['extra','Add D',!!data.nodes.D]].map(([id,name,value])=>'<button class="btn" id="'+id+'" aria-pressed="'+value+'">'+name+' · '+(value?'On':'Off')+'</button>').join('');
    $('#links').innerHTML=Object.values(data.nodes).map(o=>'<button class="btn" data-toggle="'+o.id+'">'+icon('power')+(o.online?'Disconnect ':'Reconnect ')+o.id+(o.online?'…':'')+'</button>').join('');
    for(const el of all('[data-toggle]'))el.onclick=()=>{
      const n=el.dataset.toggle;
      if(data.nodes[n].online)return inspect(n);
      Object.assign(data.nodes[n],{online:true,reason:'Reconnected in the simulation.'});
      change(n+' · Reconnected in the simulation.');
    };
    function change(msg){addLog(msg);render()}
    $('#wifi').onclick=()=>{wifi.on=!wifi.on;change(wifi.on?'A and C joined the same Wi-Fi.':'Laptop Wi-Fi switched off.')};
    $('#direct').onclick=()=>{direct.on=!direct.on;change(direct.on?'C entered direct Bluetooth range.':'C left direct Bluetooth range.')};
    $('#power').onclick=()=>{b.battery=b.battery===10?83:10;change('B battery now '+b.battery+'%.')};
    $('#extra').onclick=()=>{
      if(data.nodes.D){delete data.nodes.D;data.edges.pop();$('#dest').value='C';change('D removed from this practice network.')}
      else{data.nodes.D={id:'D',online:true,battery:74,wifi:false,reason:'Reachable from C over Bluetooth.'};data.edges.push({a:'C',b:'D',type:'ble',cost:2,on:true});$('#dest').value='D';change('D joined via C. Destination changed to D.')}
    };
  }
  function draw(){
    const area=$('#circuit');if(!area)return;
    const w=area.clientWidth,h=area.clientHeight;
    if(!w||!h)return;
    landscape($('.night'));
    const best=getPaths()[0],path=best?.route||'';
    const ids=['A',...Object.keys(data.nodes).filter(n=>n==='B'||n==='C'||data.nodes[n].lastSeen||data.nodes[n].online||n===$('#dest').value)];
    const base={A:[13,49],B:[50,21],C:[87,49],D:[50,77],E:[69,76]};
    if(ids.includes('E'))base.D=[32,76];
    const pos=Object.fromEntries(ids.map(n=>[n,[base[n][0]*w/100,base[n][1]*h/100]]));
    let wires='',badges='',devices='';
    const used=new Set();
    const weighted=data.edges.map(e=>({...e,active:path.includes(e.a+e.b)&&best.kinds[path.indexOf(e.a)]===e.type})).sort((a,b)=>+b.active-+a.active||+b.on-+a.on||a.cost-b.cost);
    for(const e of weighted){
      const key=E.pair(e.a,e.b);
      if(used.has(key)||!pos[e.b]||!pos[e.a])continue;
      used.add(key);
      const [x,y]=pos[e.a],[xx,yy]=pos[e.b];
      const good=e.on&&data.nodes[e.b].online&&(e.a==='A'||data.nodes[e.a].online);
      const cls=e.active?'flow':good?'standby':'broken';
      const mid=(x+xx)/2,cy=(y+yy)/2+(key==='A-C'?h*.055:0);
      const d='M'+x+','+y+' Q'+mid+','+cy+' '+xx+','+yy;
      wires+='<path d="'+d+'" class="'+cls+'"/>';
      if(e.active)wires+='<path d="'+d+'" class="moving"/>'+(state.lite?'':'<circle r="4" fill="#fff"><animateMotion dur="2.4s" path="'+d+'" repeatCount="indefinite"/></circle>');
      if(ids.length<5||e.active)badges+='<span class="score '+(e.active?'ok':good?'dim':'negative')+'" style="left:'+mid+'px;top:'+((y+yy)/4+cy/2)+'px">'+icon(e.type==='wifi'?'wifi':'bt')+(good?e.cost:'×')+'</span>';
    }
    for(const n of ids){
      const [x,y]=pos[n],node=data.nodes[n],on=n==='A'||(node.online&&fieldPaths(data,n).length>0);
      const role=n==='A'?'start':!on?'off':n===$('#dest').value?'end':'relay';
      const title=n==='A'?'Laptop':!on?node.paused?'Paused':node.lastSeen||!real?'Offline':'Unseen':node.battery==null?'Online':node.battery+'%';
      devices+=`<div class="device ${path.includes(n)?'linked':''} ${role}" style="left:${x}px;top:${y}px;--delay:-${n.charCodeAt(0)*.35}s"><div class="pod">${networkArt(n,role,on)}</div>
      <button data-phone="${n}" class="nameplate" aria-label="Inspect ${n}"><strong>${n}</strong>${title}</button></div>`;
    }
    area.innerHTML='<svg class="cables" aria-hidden="true">'+wires+'</svg>'+badges+devices;
    area.querySelectorAll('[data-phone]').forEach(el=>el.onclick=()=>inspect(el.dataset.phone));
  }
  function render(){
    const routes=getPaths(),p=routes[0],n=$('#dest').value;
    const liveCount=Object.values(data.nodes).filter(n=>n.online).length;
    $('#fieldBadge').textContent=real?(busy?'Checking links…':data.scanned?liveCount+' reachable':'Awaiting scan'):'Simulation';
    $('#connection').textContent=real?(busy?'Waiting for phone responses…':data.scanned?'Last scan · '+timeOf(data.scanned):'Python connected · waiting for scan'):'Practice network · simulated messages';
    $('#chosen').textContent=p?pretty(p.route)+'  ·  '+p.cost+(p.cost===1?' point':' points'):real&&!data.scanned?'Enter the room code':'No route to '+n;
    $('#chosen').className=p?'ok':'warn';
    $('#rationale').textContent=p?p.kinds.map(radio).join(' → ')+(p.penalty?' · Includes '+p.penalty+' low-battery points.':routes.length>1?' · Lowest eligible score.':' · One eligible route.'):(n==='B'&&$('#choice').value==='via'?'Choose Automatic to deliver to B itself.':real&&!data.scanned?'Start both phones and press Scan.':!data.nodes[n]?.online?(data.nodes[n]?.reason||'That phone has not joined.'):'Check the selected route mode and intermediate phones.');
    if(!p&&$('#choice').value==='via'&&n!=='B'&&(!real||data.scanned)&&!data.nodes.B.online){
      $('#rationale').textContent='Via B is unavailable. '+data.nodes.B.reason+(fieldPaths(data,n).length?' Switch to Automatic for an alternate route.':'');
    }
    $('#phones').innerHTML=Object.values(data.nodes).map(o=>{
      const reachable=fieldPaths(data,o.id).length>0;
      const why=!o.online?o.reason:!reachable?'No complete path to this phone.':o.reason;
      return `<button class="item full phoneRow" data-row="${o.id}"><b>${o.id}</b><span>${esc(why)}<small>${o.wifi==null?'Wi-Fi unknown':o.wifi?'Wi-Fi connected':'Wi-Fi unavailable'}${o.lastSeen?' · last seen '+timeOf(o.lastSeen):''}</small></span><strong class="${reachable?'ok':o.paused?'warn':'negative'}">${reachable?o.battery==null?'Online':o.battery+'%':o.paused?'Paused':o.lastSeen||!real?'Offline':'Unseen'}</strong></button>`;
    }).join('');
    all('[data-row]').forEach(b=>b.onclick=()=>inspect(b.dataset.row));
    $('#changes').innerHTML=trail(data.log,100);
    $('#problems').hidden=!data.issues.length;
    $('#problems').textContent=data.issues.join(' · ');
    $('#dispatchStatus').textContent=note||(real?'Use non-sensitive sample text.':'Simulated deliveries stay in this tab.');
    $('#receipts').innerHTML=receipts.map(r=>'<div class="receipt '+(r.ok?'ok':'negative')+'"><b>'+esc(r.ok?pretty(r.route):r.target+' · Unconfirmed')+'</b><small>'+esc(r.ok?(real?'Confirmed':'Simulated')+' · '+r.id.slice(-6)+' · '+r.kinds.map(radio).join(' → '):r.reason)+'</small></div>').join('');
    if(!real){
      for(const opt of $('#dest').options)opt.disabled=!data.nodes[opt.value];
      demoControls();
    }
    $('#sendNow').disabled=$('#sos').disabled=busy;
    if(real)for(const id of ['scan','pin','hint','key','gen'])$('#'+id).disabled=busy;
    for(const id of ['dest','choice','savePower','letter','example'])$('#'+id).disabled=busy;
    draw();
  }
  function simulate(action,text){
    const targets=action==='sos'?Object.keys(data.nodes).filter(n=>fieldPaths(data,n).length):[$('#dest').value];
    const id=randomHex(8);
    receipts=targets.map(n=>{
      const p=action==='sos'?fieldPaths(data,n,'auto',$('#savePower').checked)[0]:getPaths()[0];
      if(!p){addLog('No route to '+n+' · delivery skipped.');return {id,target:n,ok:false,reason:'No complete path.'}}
      addLog((action==='sos'?'SOS drill · ':'Simulated · ')+pretty(p.route)+' · '+text);
      return {id,target:n,ok:true,...p};
    });
    const count=receipts.filter(r=>r.ok).length;
    note=count+(count===1?' simulated delivery.':' simulated deliveries.')+' No real device contacted.';
    render();
  }
  async function dispatch(action){
    if(busy)return;
    const text=$('#letter').value.trim();
    if(action!=='scan'&&!text)return toast('Type a message first.');
    if(!real)return simulate(action,text);
    clearTimeout(timer);
    const pin=$('#pin').value,ip=$('#hint').value.trim(),key=$('#key').value.trim();
    if(!/^[0-9]{8}$/.test(pin)){auto=false;$('#autoScan').checked=false;return toast('Enter all eight room digits from C.')}
    const msg={action,pin,ip,mode:$('#choice').value,dest:$('#dest').value,smart:$('#savePower').checked};
    busy=true;note=action==='scan'?'Scanning nearby phones and checking routes…':'Waiting for a destination receipt…';
    if(action!=='scan')receipts=[];
    render();
    try{
      if(action!=='scan'){
        const body=(action==='sos'?'SOS DRILL · ':'')+text;
        if(key&&!/^[0-9a-fA-F]{32}$/.test(key))throw Error('The optional encryption key needs 32 hex digits.');
        if(new TextEncoder().encode(body).length>(key?146:240))throw Error('Shorten your message. The byte limit includes the SOS label.');
        if(!key&&body.startsWith('pae1.'))throw Error('This prefix is reserved for encrypted text.');
        const match=JSON.stringify([action,pin,action==='sos'?'*':msg.dest,body,key]);
        msg.id=last?.match===match?last.id:randomHex(8);
        msg.text=key?await protect(body,msg.id,key):body;
        last={id:msg.id,match};
      }
      data=await postAPI('mesh',msg);
      if(action==='scan')note=data.issues.length?'Scan finished with warnings.':'Scan complete. Check each device below.';
      else{
        receipts=data.results;
        const count=receipts.filter(r=>r.ok).length;
        if(count&&count===receipts.length)last=null;
        note=receipts.length?count+' of '+receipts.length+' confirmed.':'No reachable phone. Nothing sent.';
        for(const r of receipts)record('live',r.ok?'ok':'offline',r.target+' · '+(r.ok?'confirmed ':'unconfirmed ')+r.id.slice(-6),null,r.ok?[...r.route]:[]);
      }
    }catch(e){
      note=e.message;addLog('Request failed · '+e.message);
      if(action==='scan'){data.edges=[];for(const o of Object.values(data.nodes)){o.online=false;o.reason='Status unavailable. '+e.message}}
    }finally{
      busy=false;render();
      if(auto&&!document.hidden)timer=setTimeout(()=>dispatch('scan'),12000);
    }
  }
  layout();
  new ResizeObserver(draw).observe(root);
  window.addEventListener('motionchange',draw);
  document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(auto&&!document.hidden)dispatch('scan')});
}
