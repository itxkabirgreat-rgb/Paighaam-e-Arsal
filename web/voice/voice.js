"use strict";
// One bundled UI and WebRTC implementation for Android WebView and the Windows
// browser. Only encrypted discovery and SDP pass through the room exchange.
(() => {
const utf8=new TextEncoder();
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const digest=async s=>new Uint8Array(await crypto.subtle.digest("SHA-256",utf8.encode(s)));
const clock=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,"0")).join(":");
const phoneIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 3h3l2 5-2.5 2.5a14 14 0 0 0 6 6L16 14l5 2v3q0 2-2.5 2A18 18 0 0 1 3 5q0-2 2-2Z"/></svg>';
const ui='<div class="vc" data-state="idle">'+
  '<div class="vr"><div><div class="cap">Paighaam-e-Arsal</div><div class="vt">Voice calls</div></div><button data-el="close" aria-label="Close voice calls">×</button></div>'+
  '<div class="face"><strong data-el="avatar">'+phoneIcon+'</strong></div>'+
  '<div class="person" data-el="person"></div><div class="state" role="status" data-el="state"></div>'+
  '<canvas aria-label="Microphone level" width="600" height="84" data-el="meter"></canvas>'+
  '<div class="meta" data-el="quality"></div>'+
  '<div data-el="pick"><label>Available devices<select data-el="target"></select></label><button class="connect" data-el="dial" disabled>Call</button></div>'+
  '<div class="vr" data-el="buttons" hidden><button class="connect" data-el="answer">Answer</button><button data-el="mute">Mute</button><button data-el="speaker">Speaker</button><button data-el="end" class="end">End</button></div>'+
  '<div class="desc" role="alert" data-el="error"></div><div class="desc" data-el="help"></div>'+
  '<details data-el="advanced" hidden><summary>Advanced · TURN server</summary><div class="desc">Optional for restrictive networks. Use a trusted server. These settings last until you close Calls.</div>'+
  '<label>TURN URL<input data-el="url" placeholder="turns:host:5349" autocomplete="off"></label><label>Username<input data-el="user" autocomplete="off"></label><label>Password<input data-el="pass" type="password" autocomplete="off"></label></details>'+
  '<div class="sub"><div class="cap" data-el="mode"></div><div data-el="link" class="desc">Finding devices…</div></div>'+
  '<div class="sub" data-el="history" hidden><div class="cap">Recent calls · this session</div><div data-el="rows"></div></div>'+
  '<audio data-el="audio" autoplay playsinline></audio></div>';

class CallBoxes {
  async init(seed,online){
    const scope="paighaam.voice.9|"+(online?"net":"lan")+"|"+seed;
    this.room=hex(await digest("room|"+scope));
    this.key=await crypto.subtle.importKey("raw",await digest("key|"+scope),"AES-GCM",false,["encrypt","decrypt"]);
  }
  args(iv,label){return {name:"AES-GCM",iv,additionalData:utf8.encode(this.room+"|"+label)}}
  async seal(label,value){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const bytes=await crypto.subtle.encrypt(this.args(iv,label),this.key,utf8.encode(JSON.stringify(value)));
    return btoa(String.fromCharCode(...iv,...new Uint8Array(bytes)));
  }
  async open(label,raw){
    const bytes=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));
    const plain=await crypto.subtle.decrypt(this.args(bytes.slice(0,12),label),this.key,bytes.slice(12));
    return JSON.parse(new TextDecoder().decode(plain));
  }
  // One authenticated description, split at base64 boundaries for the existing
  // 1200-character envelope limit. The relay never receives unsealed SDP.
  async description(from,to,callId,desc){
    const ref=random(7);
    const value=await this.seal([from,to,callId,ref].join("|"),desc);
    const count=Math.ceil(value.length/1112);
    if(count>12)throw Error("Too many network addresses. Disconnect unused adapters and try again.");
    const size=Math.ceil(value.length/count/4)*4;
    const parts=Array.from({length:count},(_,i)=>({
      id:ref+String(i).padStart(2,"0"),kind:"msg",target:to,box:value.slice(i*size,(i+1)*size)
    }));
    return {ref,parts};
  }
  async assemble(from,to,callId,ref,count,incoming){
    if(!/^[0-9a-f]{14}$/.test(ref)||!Number.isInteger(count)||count<1||count>12)return;
    let value="";
    for(let i=0;i<count;i++){
      const part=incoming.find(p=>p.sender===from&&p.id===ref+String(i).padStart(2,"0")&&p.kind==="msg");
      if(!part||typeof part.box!=="string"||part.box.length>1200)return;
      value+=part.box;
    }
    return this.open([from,to,callId,ref].join("|"),value);
  }
}

function iceSettings(online,el){
  if(!online)return {iceServers:[]};
  const iceServers=[{urls:"stun:stun.l.google.com:19302"}];
  const url=el.url.value.trim();
  if(url || el.user.value || el.pass.value){
    if(!/^turns?:[a-z0-9.-]+(:\d{1,5})?(\?transport=(udp|tcp))?$/i.test(url)||!el.user.value||!el.pass.value)
      throw Error("Enter the TURN URL, username and password together, or clear all three.");
    iceServers.push({urls:url,username:el.user.value,credential:el.pass.value});
  }
  return {iceServers};
}
function localSDP(sdp){
  // Local-only sessions accept private host addresses and browser mDNS names.
  const lines=sdp.split("\r\n").filter(l=>{
    if(!l.startsWith("a=candidate:"))return !l.startsWith("a=remote-candidates:");
    const p=l.split(" ");
    return p[7]==="host" && (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|fe80:|f[cd][\da-f]{2}:)/i.test(p[4])||
      /^[a-z0-9-]+\.local$/i.test(p[4]));
  });
  return lines.join("\r\n");
}

function startVoice(host,config,exchange,leave,native){
  host.innerHTML=ui;
  const el=Object.fromEntries([...host.querySelectorAll("[data-el]")].map(n=>[n.dataset.el,n]));
  const view=host.querySelector(".vc"),{me,name,online,seed}=config;
  let active=null,closed=false,timer,scheduled=false,inFlight=false,seq=0,previous="",outcome="",lastError="";
  let contact=false,unavailable=false,lastRoster="",lastRing=-5000,context,analyser,drawTimer;
  const seen=new Map(),boxes=new CallBoxes(),sid=random(8);
  const now=()=>performance.now();
  const route=online?"Internet":"Local Wi-Fi";
  const failure=online?"No audio path. Try a different network or configure TURN on both devices.":"No audio path. Check the Wi-Fi, client isolation and firewall.";
  const help="Open Voice calls on both devices and keep both screens awake. "+
    (online?"Use the same room key and enable Internet relay on both.":"Use the same Wi-Fi with Internet relay off on both.");
  const schedule=(delay=0)=>{
    if(closed)return;
    if(inFlight){scheduled=true;return}
    clearTimeout(timer);timer=setTimeout(poll,delay);
  };
  el.mode.textContent=online?"Internet · WebRTC":"Local only · WebRTC";
  el.help.textContent=help;
  el.audio.volume=1;
  function sound(){
    try{
      if(!context)context=new AudioContext();
      if(context.state==="suspended")context.resume().catch(()=>{});
    }catch{}
  }
  sound();
  function ring(){
    if(now()-lastRing<2300||!context)return;
    lastRing=now();
    const osc=context.createOscillator(),gain=context.createGain(),n=context.currentTime;
    osc.frequency.value=740;
    osc.connect(gain);gain.connect(context.destination);
    gain.gain.setValueAtTime(0,n);
    for(const t of [n,n+.24]){
      gain.gain.linearRampToValueAtTime(.065,t+.02);
      gain.gain.setValueAtTime(.065,t+.12);
      gain.gain.linearRampToValueAtTime(0,t+.16);
    }
    osc.start(n);osc.stop(n+.43);
  }
  const brush=el.meter.getContext("2d"),samples=new Uint8Array(512);
  function meter(){
    const grad=brush.createLinearGradient(0,0,600,0);
    grad.addColorStop(0,"#9275ff");grad.addColorStop(.5,"#57f3d5");grad.addColorStop(1,"#6d9aff");
    brush.fillStyle=grad;brush.clearRect(0,0,600,84);
    if(analyser)analyser.getByteTimeDomainData(samples);
    for(let i=0;i<60;i++){
      const peak=analyser?Math.max(...samples.subarray(i*8,i*8+8).map(b=>Math.abs(b-128))):0;
      const h=4+Math.min(76,Math.sqrt(peak)*9);
      brush.fillRect(10*i+2,42-h/2,5,h);
    }
  }
  function network(){
    if(unavailable){
      el.link.textContent=online?"Cannot reach the room relay. Retrying…":"Local discovery unavailable. Scan the room again.";
      return;
    }
    if(!contact)return;
    const count=[...seen.values()].filter(p=>p.fresh&&now()-p.at<11000).length;
    const prefix=online?"Internet relay ready":"Local discovery active";
    el.link.textContent=active?.live?
      (online?"The room relay handles setup. Audio follows the path shown above.":"Direct audio on the local network. Internet relay off."):
      prefix+" · "+(count?count+" other "+(count===1?"device":"devices"):"looking for devices…");
  }
  function roster(){
    const peers=[...seen.values()].filter(p=>p.fresh&&now()-p.at<11000);
    const stamp=JSON.stringify(peers.map(p=>[p.id,p.name,p.state==="idle"]));
    if(stamp===lastRoster)return;
    lastRoster=stamp;
    const saved=el.target.value;
    el.target.replaceChildren();
    for(const p of peers){
      const busy=p.state!=="idle";
      const option=new Option(p.name+" · "+p.id.slice(-4)+(busy?" · busy":""),p.id);
      option.disabled=busy;el.target.add(option);
    }
    const free=peers.filter(p=>p.state==="idle");
    if(!peers.length)el.target.add(new Option("Waiting for another device…",""));
    el.target.value=free.find(p=>p.id===saved)?.id||free[0]?.id||peers[0]?.id||"";
    el.dial.disabled=!free.length;
  }
  function render(){
    network();
    const a=active,state=a?.state||"idle";
    view.dataset.state=state;
    el.pick.hidden=!!a;el.buttons.hidden=!a;
    el.advanced.hidden=!!a||!online;
    el.help.textContent=a?"Keep this screen open. Closing it ends the call.":help;
    el.error.textContent=lastError;
    el.person.textContent=a?a.peer.name:name;
    if(!a){
      el.avatar.innerHTML=phoneIcon;
      el.state.textContent=outcome||"Ready for calls";
      el.quality.textContent=route+" · Microphone off";
      roster();meter();return;
    }
    el.avatar.textContent=Array.from(a.peer.name.trim())[0].toUpperCase();
    el.answer.hidden=state!=="ring";
    el.mute.hidden=!a.stream;
    el.speaker.hidden=!native||!a.stream;
    el.mute.textContent=a.muted?"Unmute":"Mute";
    el.mute.setAttribute("aria-pressed",!!a.muted);
    el.speaker.setAttribute("aria-pressed",!!a.speaker);
    el.end.textContent=state==="ring"?"Decline":state==="live"?"End":"Cancel";
    el.state.textContent=({mic:"Waiting for microphone…",ring:"Incoming call",invite:"Calling…",accept:"Connecting audio…",live:"Connected"})[state];
    el.quality.textContent=route+(a.stream?(a.muted?" · Muted":" · Microphone on"):" · Microphone off");
  }
  function finish(reason,error="",notify=true){
    const a=active;
    if(!a)return;
    active=null;previous=a.id;outcome=reason;lastError=error;
    if(notify&&a.control?.readyState==="open")try{a.control.send("bye")}catch{}
    a.stream?.getTracks().forEach(t=>t.stop());
    a.pc?.close();a.done?.();clearInterval(drawTimer);
    el.audio.srcObject=null;analyser=null;
    if(native)native.route(false,false);
    const line=document.createElement("div"),title=document.createElement("b");
    line.className="recent";title.textContent=a.peer.name;
    line.append(title," · "+(a.caller?"Outgoing":"Incoming")+" · "+
      (a.live?clock(now()-a.live)+" · ":"")+reason+" · "+new Date().toLocaleTimeString());
    el.history.hidden=false;el.rows.prepend(line);
    if(el.rows.children.length>8)el.rows.lastChild.remove();
    render();schedule();
  }
  function stop(){
    if(closed)return;
    if(active)finish("Call ended");
    closed=true;
    clearTimeout(timer);clearInterval(pulse);context?.close().catch(()=>{});
    window.removeEventListener("pagehide",stop);
    leave();
  }
  el.close.onclick=stop;
  window.addEventListener("pagehide",stop);
  el.end.onclick=()=>finish(active?.state==="ring"?"Declined":active?.live?"Call ended":"Cancelled");
  el.mute.onclick=()=>{
    const a=active;
    if(!a?.stream)return;
    a.muted=!a.muted;
    a.stream.getAudioTracks().forEach(t=>t.enabled=!a.muted);
    render();
  };
  el.speaker.onclick=()=>{
    if(!active||!native)return;
    active.speaker=!active.speaker;native.route(true,active.speaker);render();
  };
  function control(a,ch){
    a.control=ch;
    ch.onmessage=e=>{if(active===a&&e.data==="bye")finish("Call ended","",false)};
    ch.onclose=()=>{if(active===a&&a.live)finish("Call ended","",false)};
  }
  async function microphone(a){
    sound();a.state="mic";render();
    try{
      a.settings=iceSettings(online,el);
      const stream=await navigator.mediaDevices.getUserMedia({
        video:false,audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}
      });
      if(active!==a){stream.getTracks().forEach(t=>t.stop());return}
      a.stream=stream;
      if(native)native.route(true,false);
      for(const t of stream.getTracks())t.onended=()=>{if(active===a)finish("Audio stopped","Microphone disconnected.")};
      try{
        analyser=context.createAnalyser();analyser.fftSize=512;
        context.createMediaStreamSource(stream).connect(analyser);
        drawTimer=setInterval(meter,65);
      }catch{}
      const pc=a.pc=new RTCPeerConnection(a.settings);
      pc.ontrack=e=>{
        if(active!==a||e.track.kind!=="audio")return;
        el.audio.srcObject=new MediaStream([e.track]);
        el.audio.play().catch(()=>{if(active===a)el.error.textContent="Tap to hear audio."});
      };
      pc.onconnectionstatechange=()=>{
        if(active!==a)return;
        const state=pc.connectionState;
        if(state==="connected"){
          a.disconnected=0;
          if(!a.live){
            a.state="live";a.live=now();render();schedule();
          }
        }else if(state==="failed")finish("Connection failed",failure);
        else if(state==="disconnected")a.disconnected=now();
      };
      for(const track of stream.getAudioTracks())pc.addTrack(track,stream);
      if(a.caller)control(a,pc.createDataChannel("call"));
      else pc.ondatachannel=e=>{if(active===a&&e.channel.label==="call")control(a,e.channel)};
      a.state=a.caller?"invite":"accept";a.since=now();render();schedule();
    }catch(e){
      if(active===a)finish("Could not start call",e.name==="NotAllowedError"?
        "Allow microphone access in your device settings, then try again.":e.name==="NotFoundError"?
        "No microphone found. Connect one and try again.":e.message||"Check microphone access.");
    }
  }
  el.error.onclick=()=>{if(el.audio.srcObject)el.audio.play().then(()=>{el.error.textContent=""}).catch(()=>{})};
  el.dial.onclick=()=>{
    const peer=seen.get(el.target.value);
    if(active||!peer?.fresh||peer.state!=="idle"||now()-peer.at>=11000)return;
    lastError="";
    active={peer,id:random(10),caller:true,since:now()};
    microphone(active);
  };
  el.answer.onclick=()=>{if(active?.state==="ring")microphone(active)};


  async function publishSDP(a){
    const pc=a.pc;
    await pc.setLocalDescription(await (a.caller?pc.createOffer():pc.createAnswer()));
    if(pc.iceGatheringState!=="complete" && active===a){
      await new Promise(resolve=>{
        const limit=setTimeout(resolve,online?5500:2400);
        a.done=()=>{clearTimeout(limit);resolve()};
        pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==="complete")a.done()};
      });
    }
    if(active!==a)return;
    const type=pc.localDescription.type;
    const sdp=online?pc.localDescription.sdp:localSDP(pc.localDescription.sdp);
    if(!sdp.includes("a=candidate:"))throw Error(failure);
    a.desc=await boxes.description(me,a.peer.id,a.id,{type,sdp});
    schedule();
  }
  async function negotiate(a,p,incoming){
    if(a.working||a.applied||!a.pc||a.live)return;
    a.working=true;
    try{
      if(a.caller&&!a.desc){
        a.state="accept";a.since=now();render();
        await publishSDP(a);
      }else if(p.ref){
        const desc=await boxes.assemble(p.id,me,a.id,p.ref,p.count,incoming);
        if(!desc||active!==a)return;
        if(desc.type!==(a.caller?"answer":"offer")||typeof desc.sdp!=="string"||
            !/^m=audio /m.test(desc.sdp)||/^m=(?!audio |application )/m.test(desc.sdp))
          throw Error("Incompatible call request.");
        if(!online)desc.sdp=localSDP(desc.sdp);
        await a.pc.setRemoteDescription(desc);
        a.applied=true;
        if(!a.caller&&active===a)await publishSDP(a);
      }
    }catch(e){
      if(active===a)finish("Audio setup failed",e.name==="Error"?e.message:failure);
    }finally{a.working=false}
  }
  function receive(p,incoming){
    const match=p.to===me&&p.remote===sid;
    if(!active&&match&&p.state==="invite"&&p.call!==previous&&/^[0-9a-f]{20}$/.test(p.call)){
      lastError="";
      active={peer:p,id:p.call,caller:false,state:"ring",since:now(),last:now()};
      render();ring();schedule();return;
    }
    const a=active;
    if(!a||a.peer.id!==p.id)return;
    if(a.peer.sid!==p.sid){finish("Device rejoined");return}
    if(p.previous===a.id&&p.state==="idle"){
      finish(p.outcome==="Declined"?"Declined":a.live?"Call ended":"Call cancelled","",false);
      return;
    }
    if(!match||p.call!==a.id){
      if(a.state==="invite"&&p.state!=="idle")finish("Device busy");
      return;
    }
    a.last=now();
    if(p.state==="accept"||p.state==="live")negotiate(a,p,incoming);
    if(a.live&&p.state==="live")a.desc=null;
  }
  async function poll(){
    if(closed||inFlight)return;
    inFlight=true;scheduled=false;
    try{
      const a=active;
      const current=a?.state==="mic"&&a.caller?null:a;
      const desc=current?.desc;
      const status=[name,sid,++seq,current?.state||"idle",current?.id||"",current?.peer.id||"",
        current?.peer.sid||"",previous,outcome,desc?.ref||"",desc?.parts.length||0];
      const profile=await boxes.seal("profile|"+me,status);
      if(closed)return;
      const send=desc&&(!online||!desc.posted)?desc.parts:[];
      const response=await exchange({room:boxes.room,me,profile,send});
      if(closed)return;
      if(desc)desc.posted=true;
      if(!Array.isArray(response.peers)||!Array.isArray(response.incoming))throw Error("Invalid reply");
      for(const row of response.peers.slice(0,24)){
        const id=row.device;
        if(id===me||!/^[0-9a-f]{8}$/.test(id)||typeof row.box!=="string"||row.box.length>512)continue;
        let fields;
        try{fields=await boxes.open("profile|"+id,row.box)}catch{continue}
        if(closed)return;
        if(!Array.isArray(fields))continue;
        const [title,session,tick,state,call,to,remote,last,end,ref,count]=fields;
        if(typeof title!=="string"||!title.trim()||title.length>24||!/^[0-9a-f]{16}$/.test(session)||
           !Number.isSafeInteger(tick)||!["idle","mic","invite","ring","accept","live"].includes(state))continue;
        const old=seen.get(id);
        if(old?.sid===session&&old.tick>=tick)continue;
        // Require two distinct heartbeats. A relay can retain an old profile for 40 seconds.
        const p={name:title,id,sid:session,tick,state,call,to,remote,previous:last,outcome:end,ref,count,
          at:now(),fresh:old?.sid===session};
        seen.set(id,p);
        if(p.fresh)receive(p,response.incoming);
      }
      contact=true;unavailable=false;
      roster();network();
    }catch(e){
      if(!closed){unavailable=true;network()}
    }finally{
      inFlight=false;
      schedule(scheduled?0:active?.live?2900:active?780:1500);
    }
  }
  async function quality(a){
    if(a.reading||!a.pc)return;
    a.reading=true;
    try{
      const reports=await a.pc.getStats();
      if(active!==a)return;
      let pair,audio;
      reports.forEach(row=>{
        if(row.type==="transport"&&row.selectedCandidatePairId)pair=reports.get(row.selectedCandidatePairId);
        if(!pair&&row.type==="candidate-pair"&&row.nominated&&row.state==="succeeded")pair=row;
        if(row.type==="inbound-rtp"&&row.kind==="audio")audio=row;
      });
      const types=[reports.get(pair?.localCandidateId),reports.get(pair?.remoteCandidateId)].map(c=>c?.candidateType);
      const path=types.includes("relay")?"TURN relay":types.every(t=>t==="host")?"Direct · host":pair?"Direct · WebRTC":route;
      const parts=[path];
      if(Number.isFinite(pair?.currentRoundTripTime))parts.push(Math.round(pair.currentRoundTripTime*1000)+" ms RTT");
      if(audio?.packetsReceived>0){
        const lost=Math.max(0,audio.packetsLost||0);
        parts.push((100*lost/(lost+audio.packetsReceived)).toFixed(1)+"% loss");
      }
      el.quality.textContent=parts.join(" · ")+(a.muted?" · Muted":"");
    }catch{}finally{a.reading=false}
  }
  const pulse=setInterval(()=>{
    for(const [id,p] of seen)if(now()-p.at>16000)seen.delete(id);
    roster();
    const a=active;
    if(!a)return;
    if(a.state==="ring")ring();
    if(a.live){
      el.state.textContent=(a.disconnected?"Reconnecting":"Connected")+" · "+clock(now()-a.live);
      if(a.disconnected&&now()-a.disconnected>11500)finish("Connection lost",failure);
      else quality(a);
    }else if(a.last&&now()-a.last>(online?26000:16500))finish("Device unavailable");
    else if(now()-a.since>40000)finish(a.state==="accept"?"Connection timed out":"No answer",a.state==="accept"?failure:"");
  },900);
  render();
  if(!window.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia||!crypto.subtle){
    el.link.textContent="Voice needs a current Android System WebView or Chrome with microphone support.";
  }else boxes.init(seed,online).then(()=>schedule()).catch(()=>{el.link.textContent="Cannot open this call room."});
  return stop;
}

window.openVoice=startVoice;
if(window.CallBridge){
  const bridge=window.CallBridge;
  let pending;
  window.voiceReply=result=>{
    if(!pending)return;
    if(result)pending.resolve(result);else pending.reject(Error("Unavailable"));
    pending=null;
  };
  const exchange=data=>new Promise((resolve,reject)=>{
    pending={resolve,reject};bridge.exchange(JSON.stringify(data));
  });
  window.closeVoice=startVoice(document.getElementById("phone"),JSON.parse(bridge.config()),exchange,()=>bridge.leave(),bridge);
}
})();
