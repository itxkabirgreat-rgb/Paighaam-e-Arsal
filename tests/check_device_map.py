"""Optional end-to-end browser check using a simulated room and a localhost server."""
import asyncio
import json
import os
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
import run
from desktop import mesh
ids=[f'{i:08d}' for i in range(1,7)]
names=['Adeel','Sara','Blue','Fourth','Fifth','Sixth']
room='12345678'
sent=[]
interrupted=False
loss=False
attempts=[]
async def ble(pin):return [(id,id,-47) for id in ids[:4]]
async def lan(pin,hint):return [(id,'192.168.1.'+str(i+1)) for i,id in enumerate(ids[:4])]
async def exchange(kind,peer,raw,hops):
    frame=json.loads(raw)
    n=frame['r'].split('.')[-1];i=ids.index(n)
    result='D'
    if frame['k']=='probe':
        if loss and kind=='ble' and n==ids[0]:
            raise TimeoutError()
        others=','.join(o+'2' for o in ids if o!=n)
        result='P|'+n+'|82|1|'+mesh.encode(names[i])+'|'+others+'|0|'+('abcd123456789abc' if i==0 and not frame['t'] else '')
    elif frame['k']=='pull':result='Q|abcd123456789abc|'+mesh.encode('پیغام received')
    elif frame['k']=='msg':
        attempts.append(frame['i'])
        if interrupted:raise mesh.LinkFailure('Radio disconnected during send')
        sent.append((kind,frame['r']))
    return result+mesh.mac(room,frame['s']+'|'+result)
run.MESH=mesh.Mesh(ble,lan,exchange)
server=run.ThreadingHTTPServer(('127.0.0.1',0),run.Handler)
run.HOST='%s:%d'%server.server_address
run.ORIGIN="http://"+run.HOST
server.loop=asyncio.new_event_loop()
threading.Thread(target=server.loop.run_forever,daemon=True).start()
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pl:
    browser=pl.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
    page=browser.new_page(viewport={'width':1360,'height':920})
    page.set_default_timeout(5000)
    errors=[]
    page.on("pageerror",lambda err:errors.append(str(err)))
    page.goto(run.ORIGIN+'/field.html')
    page.click('#laptop')
    page.fill('#alias','Study PC')
    page.click('#renameForm button')
    page.click('#addDevice')
    assert len(page.inner_text('.joinCode'))==8
    page.click('#closePopup')
    page.fill('#pin',room)
    assert page.is_checked('#autoScan')
    page.click('#scan')
    page.wait_for_selector('[data-row]')
    assert 'Auto-refresh is on' in page.inner_text('#scanHint')
    print(page.inner_text('#topologyCount'))
    assert page.locator('[data-row]').count()==6
    assert 'پیغام received' in page.inner_text('#chat')
    assert "-47 dBm" in page.inner_text("#readings")
    page.select_option('#metric','ble'+ids[0])
    page.click('[data-minutes="15"]')
    assert "-47 dBm" in page.inner_text('#readout')
    page.check('#useHotspot')
    assert "Hotspot" in page.inner_text('#readings')
    page.select_option('#dest',ids[1])
    page.select_option('[data-pref="00000003"]','ble')
    page.select_option('#choice','via:'+ids[2])
    assert 'Bluetooth → Bluetooth' in page.inner_text('#rationale')
    page.select_option('[data-pref="00000003"]','auto')
    page.fill('#letter','Hello from Adeel')
    page.click('#sendNow')
    page.wait_for_selector('.receipt')
    assert sent[-1]==('wifi','A.00000003.00000002'),sent
    assert 'Study PC → Blue → Sara' in page.inner_text('#chat')
    page.select_option('#batch','ble')
    page.fill('#letter','Via Bluetooth')
    page.click('#sendNow')
    page.wait_for_selector('.receipt')
    assert sent[-1][0]=='ble',sent
    page.select_option('#batch','wifi')
    assert page.inner_text('#sendNow')=='Save draft & retry'
    page.select_option('#choice','auto')
    assert not page.is_disabled('#sendNow')
    page.fill('#letter','Via Wi-Fi')
    page.click('#sendNow')
    page.wait_for_selector('.receipt')
    assert sent[-1]==('wifi','A.00000002')
    # Disconnect between selecting Send and the receipt. The timer must
    # rediscover the path and send the saved ID without another click.
    interrupted=True
    page.fill('#letter','Hold until the radio returns')
    page.click('#sendNow')
    page.wait_for_function("!document.querySelector('#scan').disabled")
    assert page.is_visible('#drafts')
    assert page.input_value('#letter')==''
    queued=attempts[-1]
    interrupted=False
    page.wait_for_selector('#drafts',state='hidden',timeout=20000)
    assert queued==attempts[-1] and attempts.count(queued)>=2
    assert 'Hold until the radio returns' in page.inner_text('#chat')
    # Cancelling a different draft must prevent its next retry.
    interrupted=True
    page.fill('#letter','Cancelled text')
    page.click('#sendNow')
    page.click('[data-cancel]')
    count=len(attempts)
    interrupted=False
    page.click('#scan')
    page.wait_for_function("!document.querySelector('#scan').disabled")
    assert count==len(attempts) and not page.is_visible('#drafts')
    page.select_option('#batch','auto')
    page.click('[data-row="00000001"]')
    page.fill('#alias',' sara ')
    page.click('#renameForm button')
    assert 'already exists' in page.inner_text('#nameError')
    page.click('#closePopup')
    page.evaluate('window.scrollTo(0,0)')
    page.wait_for_timeout(400)
    focused=page.locator('.cables path').count()
    page.click('#linkView')
    assert page.locator('.cables path').count()>focused
    page.click('#linkView')
    assert page.locator('.cables path').count()==focused
    loss=True
    page.click('#scan')
    page.wait_for_function("!document.querySelector('#scan').disabled")
    assert "timed out" in page.inner_text('#failedLinks')
    assert "timed out" in page.inner_text('#readings')
    assert "Receipt " in page.inner_text('#chat') and 'Bluetooth' in page.inner_text('#chat')
    loss=False
    page.click('#scan')
    page.wait_for_function("!document.querySelector('#scan').disabled")
    assert page.is_hidden('#failedLinks')
    if os.environ.get('PREVIEW_CHART'):
        page.locator('#signalsPanel').screenshot(path=os.environ['PREVIEW_CHART'])
    page.set_viewport_size({'width':390,'height':800})
    page.wait_for_timeout(350)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.goto((root/'web/field.html').as_uri())
    page.click('#addDevice')
    page.fill('#newName','Hamza')
    page.click('#newNode button')
    assert 'Hamza' in page.inner_text('#chosen')
    page.click('#addDevice')
    page.fill('#newName','HAMZA')
    page.click('#newNode button')
    assert 'already exists' in page.inner_text('#addError')
    page.click('#closePopup')
    page.fill('#letter','Hello')
    page.click('#sendNow')
    assert 'Hello' in page.inner_text('#chat')
    assert not errors,errors
    print("PASS: desktop add/rename, scan, six phones, transport changes, relay, automatic retry, cancel, inbox, duplicate name, mobile and offline simulator")
    browser.close()
server.shutdown()
server.server_close()
server.loop.call_soon_threadsafe(server.loop.stop)
