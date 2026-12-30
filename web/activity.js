"use strict";
const stats=state.stats;
toolbar('<button class="btn" id="export">'+icon('download')+'Export report</button>');
let timeline,cursor=0,replayTimer;
const cards=[['Delivered',stats.delivered+' / '+stats.sent],['Waiting',state.queue.length],['Reroutes',stats.reroutes],['Duplicates blocked',stats.duplicates],['Mean delay',stats.delivered?(stats.totalDelay/stats.delivered).toFixed(1)+' ms':'—']];
root.innerHTML=`<div class="statbar">${cards.map(([name,v])=>'<section><small>'+name+'</small><strong class="big">'+v+'</strong></section>').join('')}</div>
  <div class="labLayout mt"><section class="mapCard"><div class="mapHeader between"><h2>${icon('history')} Network replay</h2>
  <select id="filter" aria-label="Filter events"><option value="">All events</option>${Object.entries(names).map(([k,n])=>'<option value="'+k+'">'+n+'</option>').join('')}</select></div>
  <div id="graph" class="graph"></div><div class="mapHeader"><div id="caption"></div>
  <div class="line mt"><button class="btn" id="back">Previous</button><button class="primary" id="play"></button><button class="btn" id="next">Next</button></div>
  <input id="when" type="range" aria-label="Replay position" min="0" step="1"></div></section>
  <section class="card"><h2>${icon('clock')} Event history</h2><p>Select an event to inspect its original network. The totals above cover all simulations.</p><div class="scrollList history" id="history"></div></section></div>
  <section class="card mt"><h2>${icon('chart')} Recent delivery delays</h2><p>Each bar represents one simulated delivery. Time is the sum of its link weights.</p><div id="bars"></div></section>`;
const bars=state.received.slice(0,12).reverse(),scale=Math.max(1,...bars.map(m=>m.delay));
$('#bars').innerHTML=bars.map(m=>'<div class="bar"><small>'+m.id+'</small><div><i style="width:'+(100*m.delay/scale)+'%"></i></div><small>'+m.delay+' ms</small></div>').join('')||'<a class="textBtn" href="index.html">Send your first packet →</a>';
function stopReplay(){clearInterval(replayTimer);replayTimer=null}
function displayEvent(){
  const e=timeline[cursor],end=cursor>=timeline.length-1;
  if(end)stopReplay();
  $('#when').max=Math.max(timeline.length-1,0);$('#when').value=cursor;
  $('#back').disabled=!cursor;$('#next').disabled=end;
  $('#play').disabled=$('#when').disabled=timeline.length<2;
  $('#play').innerHTML=replayTimer?icon('pause')+'Pause':icon('play')+'Play';
  if(e?.graph)graphPicture($('#graph'),e.graph,{path:e.route});
  else $('#graph').innerHTML='<div class="emptyBlock">'+icon(e?'phone':'history')+(e?'Live device event':'No events yet')+'</div>';
  $('#caption').innerHTML=e?'<small>'+timeOf(e.time)+' · '+names[e.key]+' · '+(cursor+1)+' / '+timeline.length+'</small><p>'+esc(e.text)+'</p>':'<a class="textBtn" href="index.html">Disconnect a relay to start a recording →</a>';
  all('[data-log]').forEach(b=>b.classList.toggle('selected',+b.dataset.log===cursor));
  const active=$('[data-log].selected');if(active)$('#history').scrollTop=Math.max(0,active.offsetTop-90);
}
function jump(i){stopReplay();cursor=i;displayEvent()}
function filterLog(){
  const key=$('#filter').value;
  timeline=state.events.filter(e=>!key||key===e.key).reverse();
  $('#history').innerHTML=timeline.map((e,i)=>'<button data-log="'+i+'" class="full item log"><small>'+timeOf(e.time)+' · '+names[e.key]+'</small>'+esc(e.text)+'</button>').reverse().join('')||'<p>No matching events</p>';
  all('[data-log]').forEach(b=>b.onclick=()=>jump(+b.dataset.log));
  jump(Math.max(0,timeline.length-1));
}
$('#filter').onchange=filterLog;
$('#when').oninput=e=>jump(+e.target.value);
$('#next').onclick=()=>jump(cursor+1);
$('#back').onclick=()=>jump(cursor-1);
$('#play').onclick=()=>{
  if(replayTimer)return jump(cursor);
  if(cursor===timeline.length-1)cursor=0;
  replayTimer=setInterval(()=>{cursor++;displayEvent()},1650);displayEvent();
};
$('#export').onclick=()=>modal('Export report','<p>The report includes your simulated message text and the filtered events. Device logs omit session codes, addresses and real message text.</p><div class="line"><button class="primary" id="json">JSON report</button><button class="btn" id="csv">CSV timeline</button></div>');
popup.addEventListener('click',e=>{
  const safe=v=>'"'+String(v).replace(/^([=+@-])/,"'$1").replaceAll('"','""')+'"';
  if(e.target.id==='json')download('Paighaam-report.json',JSON.stringify({generated:new Date(),simulationTotals:stats,events:timeline},null,2),'application/json');
  if(e.target.id==='csv')download('Paighaam-events.csv','Time,Network,Event,Description,Path,Simulated ms\r\n'+timeline.map(o=>[new Date(o.time).toISOString(),o.key,o.type,o.text,safe(o.route.join(' > ')),o.delay??''].map(safe).join(',')).join('\r\n'),'text/csv;charset=utf-8');
});
filterLog();
new ResizeObserver(displayEvent).observe($('#graph'));
