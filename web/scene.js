"use strict";
// Procedural night landscapes and animated network links. The sky, hills, buildings
// and water are seeded geometry. No video or canvas animation runs behind hidden pages.
function night(canvas,city=false){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const ctx=canvas.getContext("2d"),d=Math.min(devicePixelRatio||1,1.65);
  canvas.width=w*d;canvas.height=h*d;ctx.scale(d,d);
  let seed=501;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function gradient(y1,y2,colors){
    const g=ctx.createLinearGradient(0,y1,0,y2);
    for(const [at,c] of colors)g.addColorStop(at,c);
    return g;
  }
  function light(x,y,r,c){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,c);g.addColorStop(1,'transparent');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  const horizon=h*.624;
  ctx.fillStyle=gradient(0,horizon,[[0,'#080d27'],[.31,'#231859'],[.63,'#56389e'],[.85,'#af60bd'],[1,'#ffb7a1']]);
  ctx.fillRect(0,0,w,h);
  ctx.globalCompositeOperation="screen";
  light(w*.48,h*.44,h*.75,'#5443a77a');
  light(w*.76,h*.32,h*.6,'#1b6ed14a');
  light(w*.08,h*.27,h*.7,'#007bd542');
  for(let i=0;i<w*.64;i++){
    const x=random()*w,y=random()*(horizon-12),r=random();
    ctx.fillStyle='rgba(224,231,255,'+(random()*.68+.16)+')';
    ctx.beginPath();ctx.arc(x,y,r*r*1.04+.13,0,Math.PI*2);ctx.fill();
    if(r>.974)light(x,y,6,'#9985fb8a');
  }
  // A small crescent above the distant range.
  const xMoon=w*.765,yMoon=h*.209,rMoon=Math.min(w*.024,18);
  light(xMoon,yMoon,rMoon*4,'#a8bff759');
  ctx.beginPath();ctx.arc(xMoon,yMoon,rMoon,-.92,2.85);ctx.bezierCurveTo(xMoon-.22*rMoon,yMoon+1.1*rMoon,xMoon+1.15*rMoon,yMoon+.22*rMoon,xMoon+.606*rMoon,yMoon-.8*rMoon);
  ctx.fillStyle='#eeeaff';ctx.fill();
  for(let i=0;i<38;i++){
    const y=h*(.24+random()*.34),x=random()*w;
    ctx.fillStyle='#ffbbdb15';ctx.beginPath();ctx.ellipse(x,y,random()*w*.14,random()*1.25,-.04,0,Math.PI*2);ctx.fill();
  }
  ctx.globalCompositeOperation="source-over";
  // Mountain ridges built by midpoint displacement and a winding river.
  function ridge(y,amplitude,left,right){
    const heights=[];
    function split(a,b,ya,yb,noise){
      if(b-a<2){heights[a]=ya;heights[b]=yb;return}
      const mid=Math.floor((a+b)/2),ym=(ya+yb)/2+(random()-.5)*noise;
      split(a,mid,ya,ym,noise*.62);split(mid,b,ym,yb,noise*.62);
    }
    const width=Math.ceil(w);split(0,width,y+left,y+right,amplitude);
    return heights.map((v,x)=>Math.min(y+h*.06,v+Math.sin(x/w*18+left)*h*.012));
  }
  function fillRidge(a,color){
    ctx.beginPath();ctx.moveTo(0,h);a.forEach((v,x)=>ctx.lineTo(x,v));ctx.lineTo(w,h);ctx.fillStyle=color;ctx.fill();
  }
  for(let l=0;l<4;l++){
    const y=h*(.50+.038*l),a=ridge(y,h*.225,-h*.065,-h*.075);
    for(let x=0;x<a.length;x++)a[x]+=h*(.093-Math.pow(Math.abs(x/w-.48),1.25)*.34);
    fillRidge(a,['#7561ab','#624e9c','#423583','#322963'][l]);
    if(city&&l>0){
      for(let x=0;x<w;){
        const bw=5+random()*w*.034,top=y-h*random()*(l===2?.21:.13);
        ctx.fillStyle=['','#6554a8','#403784','#211c55'][l];
        ctx.fillRect(x,top,bw,horizon-top+1);
        if(random()>.65)ctx.fillRect(x+bw*.43,top-15,1,17);
        for(let px=x+2;px<x+bw-2;px+=4)for(let py=top+3;py<horizon;py+=5)if(random()<.28){
          ctx.fillStyle=random()>.5?'#ffd2c09c':'#adbeff97';ctx.fillRect(px,py,1.5,2);
        }
        x+=bw+1;
      }
    }
  }
  ctx.fillStyle=gradient(horizon,h,[[0,'#8055aa'],[.31,'#392e78'],[.76,'#10153e'],[1,'#070d26']]);ctx.fillRect(0,horizon,w,h);
  for(let i=0;i<w*2;i++){
    const t=random(),x=random()*w,y=horizon+(h-horizon)*t;
    ctx.fillStyle='rgba(211,177,255,'+((1-t)*random()*.22)+')';
    ctx.fillRect(x,y,random()*24+2,random()*1.3+.2);
  }
  for(let l=0;l<3;l++){
    const side=h*(.41+l*.109),a=ridge(side,h*.12,4,-8);
    const col=['#292553','#18183f','#0b102b'][l];
    for(let x=0;x<a.length;x++){
      const z=Math.min(x/w,1-x/w);
      a[x]+=h*(z*(1.09+l*.28)+Math.sin(x/w*14+3*l)*.04);
    }
    fillRidge(a,col);
    for(let x=0;x<w;x+=random()*6+1){
      const y=a[Math.floor(x)]+3;
      if(y>h+28||y<horizon&&x>w*.25&&x<w*.75)continue;
      if(city){
        ctx.fillStyle=col;const high=random()*41;
        ctx.fillRect(x,y-high,14,high+4);
        if(random()>.5){ctx.fillStyle='#d496e8ad';ctx.fillRect(x+2,y-high+2,2,3)}
        continue;
      }
      const height=(.16+random()**2)*h*(.042+l*.049);
      ctx.fillStyle=col;ctx.fillRect(x-.45,y-height,.9,height+2);
      for(let k=0;k<6;k++){
        const spread=height*(.044+.018*k),top=y-height+height*.121*k;
        ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x+spread,top+height*.38);
        ctx.lineTo(x,top+height*.31);ctx.lineTo(x-spread,top+height*.38);ctx.closePath();ctx.fill();
      }
    }
  }
  ctx.fillStyle=gradient(0,h,[[0,'#080b2080'],[.47,'#090b2427'],[.72,'#070d245e'],[1,'#070a1acf']]);ctx.fillRect(0,0,w,h);
}
function networkArt(k,kind){
  const source=kind==='start',end=kind==='end';
  return MeshArt.illustration(source?'Laptop':'Phone','old'+k,source?0:end?4:k==='B'?1:2,end);
}
function scenic(container,kind,g,route,act){
  const hybrid=kind==='hybrid';
  const target=container.querySelector('.topology');
  const w=target.clientWidth,h=target.clientHeight;
  if(!w||!h)return;
  const small=w<620;
  const pos={};
  g.nodes.forEach(n=>pos[n.id]=[(small?(n.x<20?15:n.x>80?85:n.x):n.x)*w/100,n.y*h/100]);
  let lines='',badges='',nodes='',travel=[];
  for(const [i,e] of g.edges.entries()){
    const [x,y]=pos[e.a],[xx,yy]=pos[e.b];
    const edgeActive=e.on&&[e.a,e.b].every(id=>g.nodes.find(n=>n.id===id).on);
    const selected=route.path.some((id,j)=>id===e.a&&route.path[j+1]===e.b);
    const bend=hybrid?(i===0?-h*.285:h*.058):h*(i<2?-.097:.078);
    const cx=(x+xx)/2,cy=(y+yy)/2+bend;
    const curve='M'+x+','+y+' Q'+cx+','+cy+' '+xx+','+yy;
    if(selected){
      lines+=`<path d="${curve}" class="aura"/><path d="${curve}" class="flow"/><path d="${curve}" class="moving"/>`;
      for(let j=0;j<=28;j++){
        if(travel.length&&j===0)continue;
        const t=j/28,v=1-t;
        travel.push([v*v*x+2*t*v*cx+t*t*xx,v*v*y+2*t*v*cy+t*t*yy]);
      }
    }else lines+='<path d="'+curve+'" class="'+(edgeActive?'standby':'broken')+'"/>';
    const title=hybrid?['Direct Wi-Fi','Bluetooth','Relay Wi-Fi'][i]:(e.a==='A'?e.b:e.a);
    const action=hybrid?i:'BC'.indexOf(title);
    const lab=hybrid?(small&&i===2?'Wi-Fi':title)+(small?'':' · '+e.delay+' ms'):e.delay+' ms';
    badges+=`<button class="weight ${selected?'inPath':edgeActive?'':'lost'}" style="left:${cx}px;top:${(y+yy+bend)/2+(!hybrid&&small?(i<2?-11:8):0)}px" data-act="${action}" title="Toggle ${title}" aria-label="Toggle ${title} on ${e.a} to ${e.b}">${hybrid?icon(i===1?'bt':'wifi'):''}${lab}</button>`;
  }
  for(const n of g.nodes){
    const key=n.id,[x,y]=pos[key],main=key==='A'||key===g.end;
    const selected=route.path.includes(key);
    const role=!n.on?'off':key==='A'?'start':key===g.end?'end':'relay';
    const btn=main?'':hybrid?'relay':('BC'.indexOf(key));
    const tag=(main?key==='A'?'Sender':'Receiver':'Relay');
    const cap=`<span class="nameplate"><strong>${key}</strong>${tag}</span>`;
    nodes+=`<div class="device ${selected?'linked':''} ${role}" style="left:${x}px;top:${y}px;--delay:-${key.charCodeAt(0)*.74}s">
      <div class="pod">${networkArt(key,role,selected)}</div>
      ${main?cap:`<button class="disconnect" data-act="${btn}" aria-label="${n.on?'Disconnect':'Reconnect'} ${key}">${icon("power")}${n.on?'Disconnect':'Reconnect'} ${key}</button>`}</div>`;
  }
  target.innerHTML=`<svg class="cables" aria-hidden="true" width="${w}" height="${h}">${lines}</svg>${nodes}${badges}<div class="parcel" hidden><img alt="" src="plane.svg"></div>`;
  target.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>act(b.dataset.act));
  return travel;
}
function stageShell(kind){
  const hybrid=kind==='hybrid';
  return `<div class="world ${hybrid?'town':''}">
    <canvas class="night" aria-hidden="true"></canvas>
    <div class="sparks">${Array.from({length:22},(_,i)=>'<i style="left:'+(i*47%99)+'%;top:'+(i*67%93)+'%;animation-delay:-'+i*.65+'s;animation-duration:'+(6+i%6)+'s"></i>').join('')}</div>
    <div class="topology" role="group" aria-label="Interactive route"></div>
    <div class="overlayTop"><span id="status" role="status"></span><div class="player">
      <button id="speed" title="Change speed" aria-label="Change speed">1×</button><button id="pause" title="Pause" aria-label="Pause">${icon('pause')}</button><button id="reset" title="Reset diagram" aria-label="Reset diagram">${icon("reset")}</button>
    </div></div>
    <div class="legend"><span>Active</span><span>Standby</span><span>Offline</span></div>
    <button id="undo" class="undo">${icon('undo')}Undo</button>
  </div>`;
}
function graphPicture(el,g,opts={}){
  const w=el.clientWidth||600,h=el.clientHeight||370;
  const ids=Object.fromEntries(g.nodes.map(n=>[n.id,n]));
  let stroke='',labels='',devices='';
  const pos=n=>[20+(w-40)*n.x/100,20+(h-40)*n.y/100];
  const used=[];
  const selected=opts.edges||[];
  const set=new Set(selected.map(([a,b])=>E.pair(a,b)));
  const hot=new Set(opts.hot||[]);
  const points=opts.path||[];
  points.slice(1).forEach((b,i)=>set.add(E.pair(points[i],b)));
  const bridge=new Set((opts.bridges||[]).map(([a,b])=>E.pair(a,b)));
  for(const e of g.edges){
    const [a,b]=[ids[e.a],ids[e.b]],[x,y]=pos(a),[xx,yy]=pos(b);
    const k=E.pair(a.id,b.id),live=e.on&&a.on&&b.on;
    const cls=!live?'broken':bridge.has(k)?'weak':set.has(k)?'flow':'dim';
    let mx=(x+xx)/2,my=(y+yy)/2;
    let curve='M'+x+' '+y+' L'+xx+' '+yy;
    // A new shortcut may pass straight through a relay. Test a few gentle curves
    // and keep the first one with enough space for the line and its label.
    if(g.nodes.length<17){
      const dx=xx-x,dy=yy-y,length=Math.hypot(dx,dy)||1;
      const others=g.nodes.filter(n=>n!==a&&n!==b).map(pos);
      let best=Infinity;
      for(const offset of [0,-56,56,-92,92,-131,131]){
        const ox=-dy/length*offset,oy=dx/length*offset;
        const cx=(x+xx)/2+ox,cy=(y+yy)/2+oy;
        let score=Math.abs(offset)*.02;
        for(let i=1;i<14;i++){
          const t=i/14,u=4*t*(1-t);
          const px=x+t*dx+ox*u,py=y+t*dy+oy*u;
          if(px<16||px>w-16||py<16||py>h-16)score+=750;
          for(const [nx,ny] of others)score+=Math.max(0,(i===7?42:28)-Math.hypot(px-nx,py-ny));
        }
        for(const [lx,ly] of used)score+=Math.max(0,32-Math.hypot(lx-cx,ly-cy))*8;
        if(score<best){
          mx=cx;my=cy;best=score;
          curve='M'+x+' '+y+' Q'+(mx+ox)+' '+(my+oy)+' '+xx+' '+yy;
        }
        if(!score)break;
      }
      used.push([mx,my]);
    }
    stroke+='<path class="'+cls+'" d="'+curve+'"/>';
    if(g.nodes.length<17)labels+='<button class="linkNum '+cls+'" data-pair="'+k+'" aria-label="'+k+' · '+e[opts.weight||'delay']+'" style="left:'+mx+'px;top:'+my+'px" title="'+k+' · '+e.delay+' ms · cost '+e.cost+'" '+(opts.edge?'':'disabled')+'>'+e[opts.weight||'delay']+'</button>';
  }
  for(const n of g.nodes){
    const [x,y]=pos(n),id=n.id;
    const cls=!n.on?'isOff':hot.has(id)?'hot':points.includes(id)||selected.flat().includes(id)?'chosen':'';
    const label=g.nodes.length<=16?(n.id===g.start?'Sender':n.id===g.end?'Receiver':''):'';
    devices+=`<button type="button" class="graphNode ${cls}" data-node="${id}" style="left:${x}px;top:${y}px" title="Device ${id} · ${n.on?'Online':'Offline'}" ${opts.click?'':'disabled'}>${id}<small>${label}</small></button>`;
  }
  el.innerHTML='<svg class="cables" aria-hidden="true">'+stroke+'</svg>'+labels+devices;
  if(opts.edge)el.querySelectorAll('[data-pair]').forEach(b=>b.onclick=()=>opts.edge(b.dataset.pair));
  if(opts.click)el.querySelectorAll('[data-node]').forEach(b=>b.onclick=()=>opts.click(b.dataset.node));
}
