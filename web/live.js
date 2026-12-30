"use strict";
const modes={
  auto:['Automatic','Try the laptop → receiver directly first. If there is no receipt, retry the same message through the relay.'],
  bluetooth:['Bluetooth only','Laptop → relay over Bluetooth. The relay is the destination for this test.'],
  relay:['Through relay','Laptop → relay over Bluetooth, then relay → receiver over local Wi-Fi. This keeps the laptop online for a video call.'],
  wifi:['Direct LAN','the laptop → receiver on the local network. The laptop contacts the receiver directly.']
};
if(typeof document!=='undefined')initLive();
async function initLive(){
  const local=!!(await bridge());
  root.innerHTML=`<div class="card banner between"><div><h2>${icon('terminal')} ${local?'Python bridge connected':'Original relay · Windows only'}</h2>
  <p>${local?'Use two Android phones on a private Wi-Fi network. Keep both apps in the foreground.':'This preview runs simulations. Extract the ZIP, double-click Start-Paighaam.bat on the laptop, then open Original relay in the window it launches.'}</p></div>
  <a href="hybrid.html" class="btn">Try hybrid relay ${icon('arrow')}</a></div>
  <div class="pair mt"><section class="card"><h2>${icon('send')} Send from laptop</h2>
  <form id="hardware" autocomplete="off"><fieldset id="fields" ${local?'':'disabled'}>
    <label class="mt">Mode<select id="transport">${Object.entries(modes).map(([k,[name]])=>'<option value="'+k+'">'+name+'</option>').join('')}</select></label>
    <p id="explain"></p><div class="two"><label id="ipField">Receiver IPv4 address<input placeholder="192.168.1.24" id="ip" maxlength="15"></label>
    <label>Session code<input id="pin" type="password" inputmode="numeric" autocomplete="off" placeholder="8 digits" pattern="[0-9]{8}" maxlength="8" required></label></div>
    <label class="mt">Message<textarea id="outgoing" maxlength="240" required rows="3" placeholder="Hello from laptop"></textarea></label>
    <div class="between"><small id="length"></small><label id="encryption" class="check"><input type="checkbox" id="protect"> Encrypt text</label></div>
    <section id="secret" hidden><p>Set this key on the receiver before starting its receiver. Share it privately. The relay only forwards the encrypted text.</p>
    <label>Shared key<input id="key" type="password" pattern="[0-9A-Fa-f]{32}" maxlength="32" placeholder="32 hex digits" autocomplete="off"></label>
    <div class="line mt"><button type="button" class="btn" id="generate">Generate key</button><button type="button" class="btn" id="reveal">Show</button></div></section>
    <button class="primary mt" type="submit" id="sendLive">${icon('send')} Send message</button></fieldset></form>
    <p>Use sample text. The code and routing details remain visible on the network. Encryption is optional for messages to the receiver.</p></section>
  <div><section class="card"><h2>${icon('radio')} Delivery status</h2><div id="receipt" aria-live="polite"><p>${local?'Waiting for your first send.':'No local Python connection. Sending is disabled.'}</p></div></section>
  <section class="card mt"><h2>${icon('phone')} Phone setup</h2>
  <ol class="instructions"><li>Install Paighaam Mesh on both phones and tap Open original relay tools. Connect both to the same private Wi-Fi.</li>
  <li>On the receiving phone select <b>Receiver</b>. Leave the optional key blank for the first test. Tap <b>Start receiver</b> and note the IP and code.</li>
  <li>On the relay enter the receiver’s IP and code. Run <b>Wi-Fi test</b>, then select <b>Relay</b> and tap <b>Start relay</b>. Allow Nearby devices.</li>
  <li>Turn on Bluetooth on the laptop. Select <b>Through relay</b> to test both hops. Check the receiver’s screen. Then try <b>Automatic</b>.</li></ol>
  <a class="textBtn" href="guide.html">Presentation notes ${icon('arrow')}</a></section></div></div>`;
  const mode=$('#transport'),message=$('#outgoing'),secret=$('#key'),box=$('#protect'),fields=$('#fields');
  const keyed=()=>mode.value!=='bluetooth'&&box.checked;
  let last=null;
  function update(){
    const ip=['wifi','auto'].includes(mode.value);
    $('#explain').textContent=modes[mode.value][1];
    $('#ipField').hidden=!ip;$('#ip').required=ip;
    $('#encryption').hidden=mode.value==='bluetooth';$('#secret').hidden=!keyed();
    secret.disabled=!keyed();secret.required=keyed();
    const n=new TextEncoder().encode(message.value.trim()).length,max=keyed()?146:240;
    $('#length').textContent=n+' / '+max+' UTF-8 bytes';$('#length').className=n>max?'negative':'';
    $('#sendLive').disabled=n>max;
  }
  mode.onchange=message.oninput=box.onchange=update;
  $('#generate').onclick=()=>{secret.value=randomHex(16);toast('Key generated. Enter it privately on C.')};
  $('#reveal').onclick=()=>{secret.type=secret.type==='password'?'text':'password';$('#reveal').textContent=secret.type==='password'?'Show':'Hide'};
  update();
  $('#hardware').onsubmit=async ev=>{
    ev.preventDefault();if(!local||fields.disabled)return;
    const text=message.value.trim();if(!text)return toast('Enter a message.');
    if(!keyed()&&text.startsWith('pae1.'))return toast('This prefix is reserved. Change the beginning of the message.');
    const data={mode:mode.value,ip:$('#ip').value.trim(),code:$('#pin').value};
    const match=JSON.stringify([text,data.code,data.mode==='bluetooth',keyed()?secret.value:'']);
    const id=last?.match===match?last.id:randomHex(8);
    fields.disabled=true;
    $('#receipt').innerHTML='<p>Awaiting a receipt for '+id+'…</p>';
    try{
      data.id=id;data.text=keyed()?await protect(text,id,secret.value):text;
      last={match,id};
      const reply=await postAPI('send',data);
      const ok=reply.ok&&reply.id===id;
      const summary=(ok?'Confirmed · '+reply.route:'Unconfirmed')+' · '+reply.elapsed+' ms';
      $('#receipt').innerHTML='<h2 class="mt '+(ok?'ok':'negative')+'">'+esc(summary)+'</h2><p>'+id+'</p><ol>'+reply.steps.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol>';
      record('live',ok?'ok':'offline',summary,null,reply.route?reply.route.split(' → '):[]);
      if(ok)last=null;
    }catch(error){$('#receipt').textContent=error.message}
    finally{fields.disabled=false;update()}
  };
}
