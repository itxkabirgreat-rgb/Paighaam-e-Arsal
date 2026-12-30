"use strict";
// Keep measurements only while this room is open. Missing samples remain gaps.
class RoomSignals {
  constructor(panel){
    this.panel=panel;
    this.series=new Map();
    this.window=1;
    this.chosen='';
    panel.innerHTML='<div class="between scopeHead"><div><h2>'+icon('pulse')+' Live signals</h2><p class="help">Updated on scan · last 15 minutes</p></div>'+
      '<div class="line"><select id="metric" aria-label="Measurement"></select><div class="switcher" id="range">'+
      [1,5,15].map(n=>'<button data-minutes="'+n+'" aria-pressed="'+(n===1)+'">'+n+' min</button>').join('')+'</div></div></div>'+
      '<div class="scopeLayout"><div><div id="readout"></div><canvas id="trace" aria-label="Signal history"></canvas><div id="inspectPoint">Move over a reading to see its time.</div></div>'+
      '<div id="readings" aria-label="Latest readings"></div></div>'+
      '<p class="help">Red marks a failed check. Gaps mean no measurement. A less negative dBm is stronger. Latency is the time for a reply. Wi-Fi includes hotspot connections.</p>';
    this.menu=panel.querySelector('#metric');
    this.canvas=panel.querySelector('canvas');
    this.menu.onchange=()=>{this.manual=true;this.select(this.menu.value)};
    for(const b of panel.querySelectorAll('[data-minutes]'))b.onclick=()=>{
      this.window=+b.dataset.minutes;
      for(const el of panel.querySelectorAll('[data-minutes]'))el.setAttribute('aria-pressed',el===b);
      this.draw();
    };
    this.canvas.onpointermove=e=>this.draw(e.offsetX);
    this.canvas.onpointerleave=()=>this.draw();
    this.resizer=new ResizeObserver(()=>this.draw());
    this.resizer.observe(this.canvas);
    this.clear();
  }
  clear(){
    this.series.clear();this.chosen='';this.lastScan=0;this.manual=false;this.refresh();
  }
  add(id,title,unit,value,state,down=false,at=Date.now()){
    if(!this.series.has(id)||this.series.get(id).unit!==unit)this.series.set(id,{points:[],unit});
    const line=this.series.get(id);
    line.title=title;
    line.points.push({at,value:Number.isFinite(value)?value:null,state,down});
    line.points=line.points.filter(p=>at-p.at<=900000).slice(-400);
  }
  scan(data,label,hotspot){
    if(!data.scanned||data.scanned===this.lastScan)return;
    this.lastScan=data.scanned;
    const at=data.scanned,wlan=data.wlan||{};
    this.add('wifi',hotspot?'Laptop · Hotspot Wi-Fi':'Laptop · Wi-Fi',wlan.unit||this.series.get('wifi')?.unit||'%',wlan.value,
      wlan.unit?'Access point signal':'Signal unavailable from Windows',false,at);
    const active=new Set();
    for(const e of data.edges.filter(e=>e.a==='A'&&e.type!=='net')){
      const id=e.type+e.b, title=label(e.b);
      active.add(id);
      if(e.type==='ble'){
        this.add(id,title+' · Bluetooth','dBm',e.rssi,e.on?
          (e.rssi==null?'No fresh RSSI':'Weight '+e.cost)+(e.held?' · GATT open':''):e.reason,!e.on,at);
      }else{
        this.add(id,title+' · Wi-Fi probe','ms',e.on?e.ms:null,e.on?'Local round trip':e.reason,!e.on,at);
      }
    }
    for(const [id,n] of Object.entries(data.nodes)){
      if(n.wifiDbm!=null){
        active.add('ap'+id);
        this.add('ap'+id,label(id)+(n.hotspot?' · Hotspot':' · Wi-Fi'),'dBm',n.wifiDbm,'Phone to access point',false,at);
      }
    }
    for(const [id,series] of this.series)if(!active.has(id)&&id!=='wifi'&&id!=='relay')
      this.add(id,series.title,series.unit,null,'No current report',false,at);
    this.refresh();
  }
  relay(ms){
    this.add('relay','Internet relay','ms',ms,ms==null?'Relay unavailable':'HTTPS round trip',ms==null);
    this.refresh();
  }
  select(id){
    this.chosen=id;this.menu.value=id;
    for(const b of this.panel.querySelectorAll('[data-track]'))b.setAttribute('aria-pressed',b.dataset.track===id);
    this.draw();
  }
  refresh(){
    const lines=Array.from(this.series);
    this.menu.innerHTML=lines.map(([id,s])=>'<option value="'+esc(id)+'">'+esc(s.title)+'</option>').join('')||'<option>Waiting for scan</option>';
    this.panel.querySelector('#readings').innerHTML=lines.map(([id,s])=>{
      const last=s.points.at(-1);
      return '<button data-track="'+esc(id)+'"><span>'+esc(s.title)+'</span><b class="'+(last.down?'negative':'ok')+'">'+
        (last.down?'×':last.value==null?'—':last.value+' '+s.unit)+'</b><small>'+esc(last.state)+'</small></button>';
    }).join('')||'<p>Scan to start measuring. Keep Auto-refresh on to collect a history.</p>';
    for(const b of this.panel.querySelectorAll('[data-track]'))b.onclick=()=>{this.manual=true;this.select(b.dataset.track)};
    if(!this.chosen||(!this.manual&&this.series.get(this.chosen)?.points.at(-1).value==null))this.chosen=(lines.find(([,s])=>s.points.at(-1).value!=null)||lines[0]||[''])[0];
    this.select(this.chosen);
  }
  draw(pointer){
    const cv=this.canvas,w=cv.clientWidth,h=cv.clientHeight;
    if(!w||!h)return;
    const scale=Math.min(2,window.devicePixelRatio||1);
    cv.width=w*scale;cv.height=h*scale;
    const ctx=cv.getContext('2d'),s=this.series.get(this.chosen);
    ctx.scale(scale,scale);
    const last=s?.points.at(-1),end=Math.max(this.lastScan||0,last?.at||Date.now()),start=end-this.window*60000;
    const points=(s?.points||[]).filter(p=>p.at>=start);
    const max=s?.unit==='ms'?Math.max(100,...points.map(p=>(p.value||0)+20)):s?.unit==='dBm'?-10:100;
    const min=s?.unit==='dBm'?-130:0;
    const x=t=>40+(w-54)*(t-start)/(end-start),y=v=>13+(h-62)*(max-v)/(max-min);
    const val=p=>p?.value==null?'—':p.value+' '+s.unit;
    this.panel.querySelector('#readout').textContent=(s?s.title+'   ·   '+val(last):'Waiting for readings');
    ctx.font='11px Manrope, sans-serif';
    ctx.strokeStyle='#97baff26';ctx.fillStyle='#adc0de';
    for(let i=0;i<=4;i++){
      const v=Math.round(min+(max-min)*i/4);
      ctx.textAlign='right';ctx.fillText(String(v),34,y(v)+4);
      ctx.beginPath();ctx.moveTo(40,y(v));ctx.lineTo(w-14,y(v));ctx.stroke();
    }
    const ticks=this.window===1?4:this.window;
    for(let i=0;i<=ticks;i++){
      const t=start+i*(end-start)/ticks;
      ctx.beginPath();ctx.moveTo(x(t),13);ctx.lineTo(x(t),h-49);ctx.stroke();
      if(i%Math.ceil(ticks*62/(w-54))===0||i===ticks){
        ctx.textAlign=i===0?'left':i===ticks?'right':'center';
        ctx.fillText(i===ticks?'Now':new Date(t).toTimeString().slice(this.window===1?3:0,this.window===1?8:5),x(t),h-9);
      }
    }
    let prior,nearest;
    for(const p of points){
      const connected=prior&&p.at-prior.at<30000;
      ctx.fillStyle=p.down?'#ff768c':p.value==null?'#394764':'#5cdacb';
      const from=connected?x(prior.at):x(p.at)-2;
      ctx.fillRect(from,h-38,x(p.at)-from+1,5);
      if(p.value!=null){
        ctx.strokeStyle='#62efda';ctx.lineWidth=2;ctx.fillStyle='#8cf6f3';
        if(connected&&prior.value!=null){
          ctx.beginPath();ctx.moveTo(x(prior.at),y(prior.value));ctx.lineTo(x(p.at),y(p.value));ctx.stroke();
        }
        ctx.beginPath();ctx.arc(x(p.at),y(p.value),p===last?4:2,0,Math.PI*2);ctx.fill();
      }
      if(pointer!=null&&(!nearest||Math.abs(x(p.at)-pointer)<Math.abs(x(nearest.at)-pointer)))nearest=p;
      prior=p;
    }
    if(nearest){ctx.fillStyle='#ffffff70';ctx.fillRect(x(nearest.at),13,1,h-62)}
    const p=nearest||last;
    this.panel.querySelector('#inspectPoint').textContent=p?new Date(p.at).toLocaleTimeString()+' · '+val(p)+' · '+p.state:'No samples yet';
  }
}
