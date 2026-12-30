"use strict";
// Each display and its light pool use independent gradients so devices can move,
// switch roles and change their illumination without a raster animation.
const MeshArt=(()=>{
 const types=['Laptop','Phone','Tablet','Router','Desktop','Server'];
 const palette=[
  ['#4af2dc','#00869b','#02365d','#7ffffb'], // turquoise
  ['#ae87ff','#7640f7','#321178','#e0c8ff'],
  ['#65abff','#255ef9','#151c79','#9ddeff'],
  ['#ff89cb','#d434a2','#600f75','#ffc6ea'],
  ['#ffb35d','#fa5d34','#8e2946','#ffe3a7'],
  ['#4de4fc','#237efc','#12306e','#bff9ff'],
  ['#8af3b7','#0aab77','#034b57','#c6ffdb']
 ];
 function illustration(type,key,tint,reverse=false,transport="wifi"){
  const [c,b,d,l]=palette[tint],id='ma'+key,url=t=>'url(#'+id+t+')';
  const linear=(t,colors,extra='x1="0" x2=".75" y1="0" y2="1"')=>'<linearGradient id="'+id+t+'" '+extra+'>'+colors.map((color,i)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="'+color+'"/>').join('')+'</linearGradient>';
  const rect=(x,y,w,h,r,fill,props='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${props}/>`;
  const path=(v,f,props='')=>`<path d="${v}" fill="${f}" ${props}/>`;
  const ell=(rx,ry,y,f,s='none',sw=1,o=1)=>`<ellipse cx="60" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" stroke="${s}" stroke-width="${sw}" opacity="${o}"/>`;
  const def=`<defs>
   ${linear('body',[l,b,d,'#090d25',b],'x1="0" x2="1" y1="0" y2=".15"')}
   ${linear('rim',[l,'#f9ffff',c,b,c])}${linear('face',[d,b,c,l])}
   ${linear('dark',[d,'#070d20',d])}${linear('deck',[d,c,b,d])}
   ${linear('metal',['#64678f','#202541','#0b1129','#3c4165'])}
   ${linear('glass',['#16152d',d,b,c])}
   <radialGradient id="${id}mist"><stop stop-color="${c}" stop-opacity=".53"/><stop offset="1" stop-color="${b}" stop-opacity="0"/></radialGradient>
   <radialGradient id="${id}pad"><stop stop-color="${c}" stop-opacity=".21"/><stop offset=".74" stop-color="${d}" stop-opacity=".45"/><stop offset="1" stop-color="${b}" stop-opacity=".6"/></radialGradient>
   </defs>`;
  const base=ell(65,21,89,url('mist'))+ell(55,15,89,'none',c,.65,.29)+ell(47,12.8,90,d,c,.6,.7)+ell(47,12.8,87,'#0c122b',c,1.3)+ell(46,12.3,87,url('pad'))+ell(38,9,87,'none',l,.7,.56)+ell(28,6,87,url('mist'))+
   `<path d="M15 84Q26 74 57 74M84 98Q102 95 106 89" stroke="${l}" fill="none" stroke-width="1.7" stroke-linecap="round"/>`;
  const wifi=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})" stroke="#fcffff" stroke-linecap="round" stroke-width="2.7" fill="none">
    <path d="M-12 -5Q0 -15 12 -5M-8 -1Q0 -8 8 -1M-4 3Q0 -.4 4 3"/><circle cy="7" r="1.8" fill="white" stroke="none"/></g>`;
  function signal(x,y,scale){
   if(transport==='wifi')return wifi(x,y,scale);
   const marks={net:'M-10 0A10 10 0 1 0 10 0A10 10 0 1 0 -10 0M0 -10Q-8 0 0 10Q8 0 0 -10M-10 0H10',ble:'M-7 -6L6 5L0 10V-10L6 -5L-7 6',off:'M-6 -6L6 6M-6 6L6 -6',idle:'M-7 0H7'};
   return '<g transform="translate('+x+' '+y+') scale('+scale+')" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+marks[transport]+'"/></g>';
  }
  function display(w,h,phone=false){
   return rect(-2,-2,w+4,h+4,phone?6:3,url('body'),'stroke="'+l+'" stroke-width="1"')+
   rect(-1,-1,w+2,h+2,phone?5:2,'#0a1028')+rect(1,1,w-2,h-2,phone?4:1,url('glass'))+
   `<svg x="1" y="1" width="${w-2}" height="${h-2}" viewBox="0 0 80 50" preserveAspectRatio="none"><path fill="${c}" opacity=".35" d="M0 34Q47 41 80 3V0H0Z"/>
    <path d="M0 48C20 18 55 50 80 4V50H0" fill="${d}" opacity=".67"/><path d="M1 45C36 32 53 57 80 24L80 50H1Z" fill="${c}" opacity=".65"/>
    <path d="M0 38Q61 55 80 12" stroke="${l}" stroke-width="1.6" opacity=".8" fill="none"/><path d="M0 0H50L2 33Z" fill="white" opacity=".09"/><path class="screenGlint" d="M-5 -1H17L-11 51H-33Z" fill="white" opacity=".22"/></svg>`+
   (phone?rect(w/2-4,1.5,8,2,1,'#101327')+rect(w/2-5,h-3,10,.9,1,'#ffffffcc'):'')+signal(w/2,h/2,phone?.69:.88);
  }
  let device='';
  if(type==='Laptop'){
   device=`<g transform="matrix(.96 .15 -.09 .98 27 21)">${rect(-4,-2,75,47,4,url('body'))}${display(69,42)}</g>`+
    path("M21 64 92 75 108 84Q109 89 104 90L33 83 13 71Q11 67 21 64",url('body'),'stroke="'+c+'" stroke-width=".9"')+
    path("M21 63 92 74 108 84 35 78 13 68Z",url('deck'),'stroke="'+l+'" stroke-width="1"')+
    `<g transform="matrix(1 .132 1.55 .86 26 65)">${rect(0,0,59,8,1,'#080e25')}<path d="M2 2H57M2 4H57M2 6H57" stroke="${c}" opacity=".76" stroke-dasharray="3.4 1.2" stroke-width="1"/>${rect(22,9,18,3,.7,'#e9ffff73')}</g>`+path("M36 79 106 85",'none','stroke="'+l+'" opacity=".85"');
  }else if(type==='Desktop'){
    device=path('M42 83 61 78 84 83 64 89 42 86Z',url('deck'),'stroke="'+c+'"')+
    path("M55 56 67 61 67 80 73 83 58 83 53 81Z",url('metal'),'stroke="'+c+'"')+
    `<g transform="matrix(.99 .09 0 1 23 16)">${rect(-4,-2,80,51,4,url('body'))}${display(74,45)}${rect(0,46,75,3,1,url('deck'))}${rect(35,47,4,1,.5,l)}</g>`;
  }else if(type==='Tablet'||type==='Phone'){
   const w=type==='Tablet'?51:33, h=type==='Tablet'?64:67;
   device=`<g transform="matrix(.99 .17 -.04 1 ${62-w/2} ${type==='Tablet'?12:11})">
    ${rect(-5,-1,w+5,h+4,6,url('body'),'stroke="'+c+'" stroke-width=".8"')}
    ${rect(-5,13,1,10,.4,l)}${rect(-5,26,1,7,.4,l)}${display(w,h,true)}</g>`;
  }else if(type==='Router'){
   const aerial=x=>`<g transform="translate(${x} 0) rotate(${x<60?-5:5} 0 64)">${rect(-2,25,5,42,2,url('body'),'stroke="'+l+'" stroke-width=".9"')}${rect(-2.1,25,5.3,7,2,l)}</g>`;
   device=aerial(27)+aerial(90)+
    path("M20 63 53 57 102 65V78Q100 81 96 81L68 88Q64 89 60 88L19 80Q14 79 14 74V68Z",url('dark'),'stroke="'+c+'" stroke-width="1.3"')+
    path("M15 67Q12 65 19 64L49 57Q52 56 57 57L100 64Q105 66 100 68L69 76Q65 77 60 76Z",url('face'),'stroke="'+l+'" stroke-width="1.2"')+
    path("M64 77V87L101 78V68Z",url('body'))+
    `<path d="M21 74 52 80" stroke="${l}" stroke-width="2.7" stroke-dasharray="3 3"/><path d="M76 79 96 74" stroke="${c}" stroke-dasharray="1 2" stroke-width="4"/>`+
    `<g class="air" style="color:${c}">${wifi(59,37,1.42)}</g>`;
  }else{
    for(let i=0;i<3;i++)device+=`<g transform="translate(0 ${i*20})">${path("M26 29 71 22 94 26 94 42 67 48 26 45Z",url('metal'),'stroke="'+c+'"')}${path("M26 29 50 21 94 26 67 33Z",url('face'))}${rect(34,36,21,2,1,c)}${rect(57,37,4,3,1,l)}</g>`;
  }
  return `<svg aria-hidden="true" viewBox="0 0 120 110" class="hardware" overflow="visible">${def}${base}<g class="hovercraft"><g transform="${reverse?'translate(120 0) scale(-1 1)':''}">${device}</g></g></svg>`;
 }
 return {palette,types,illustration};
})();

// A sparse star field, an isometric dot grid and two continuous ridgelines.
// Rasterize the fine linework only on resize. CSS supplies the ambient motion.
function landscape(canvas){
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(w<1||h<1)return;
 const ratio=Math.min(2,window.devicePixelRatio||1);
 if(canvas.width===Math.round(w*ratio)&&canvas.height===Math.round(h*ratio)&&canvas.dataset.landscape)return;
 canvas.dataset.landscape='1';canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
 const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
 let seed=79;
 function random(){seed=seed*16807%2147483647;return seed/2147483647}
 for(let y=0;y<h;y+=24){
   for(let x=(y%48?18:6);x<w;x+=24){
     ctx.fillStyle='rgba(173,166,255,'+(.085+.075*Math.sin(y/h*Math.PI))+')';
     ctx.fillRect(x,y,1.45,1.45);
   }
 }
 for(let i=0;i<w*h/1800;i++){
   const x=random()*w,y=random()*h,r=.28+random()**5*1.14;
   ctx.fillStyle='rgba(203,212,255,'+(.12+random()*.51)+')';
   ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
 }
 const waves=(side,phase,col)=>{
  ctx.save();if(side){ctx.translate(w,0);ctx.scale(-1,1)}
  const max=w*.89;
  const gradient=ctx.createLinearGradient(0,0,max,0);
  gradient.addColorStop(0,col);gradient.addColorStop(.35,col+'94');gradient.addColorStop(1,col+'00');
  const curve=(t,k)=>h*(.93-.265*Math.exp(-5*t)+.043*Math.sin(t*11+phase+k*1.15)+.089*Math.sin(t*7+phase+1.5*k)+k*(.34-.25*Math.sin(t*3+.28)));
  ctx.strokeStyle=gradient;
  for(let n=0;n<70;n++){
   const k=n/69;
   ctx.beginPath();ctx.lineWidth=n%8===0?1.1:.72;
   ctx.globalAlpha=.13+.36*(1-k)**3;
   for(let x=0;x<=max;x+=4)ctx.lineTo(x,curve(x/max,k));
   ctx.stroke();
  }
  for(let n=0;n<1250;n++){
    const t=random()**1.6,k=random()**1.7;
    const x=t*max,y=curve(t,k)+(random()-.5)*h*.08;
    ctx.fillStyle=gradient;ctx.globalAlpha=random()*.75;
    ctx.fillRect(x,y,random()*2,1.5);
  }
  ctx.restore();
 };
 waves(0,-1.7,'#665dff');waves(1,-.3,'#a452fc');
}
if(typeof module!=='undefined')module.exports=MeshArt;
