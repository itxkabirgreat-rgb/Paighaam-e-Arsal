'use strict';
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
