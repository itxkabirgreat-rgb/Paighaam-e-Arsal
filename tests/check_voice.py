"""Exercise the bundled phone screen against the desktop with real WebRTC
peer connections and Chromium test microphones. No physical phone required.
Pass the JVM test classpath as argument 1. Start relay/server.mjs for online.
"""
import asyncio
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import secrets
import socket
import struct
import subprocess
import sys
import threading
import time
import urllib.request
from unittest.mock import patch

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import run
from desktop import mesh

# Keep a reference for assertions without adding debug methods to the APK.
PROBE = """
window.pcs=[];window.voiceTracks=[];
const Orig=window.RTCPeerConnection;
window.RTCPeerConnection=class extends Orig {
 constructor(cfg){super(cfg);window.pcs.push(this)}
 addTrack(track,...args){window.voiceTracks.push(track);return super.addTrack(track,...args)}
};
"""
HAS_AUDIO = """async () => {
 const pc=pcs.at(-1);
 if (!pc || pc.connectionState!=='connected')return false;
 const stats=[...(await pc.getStats()).values()];
 return stats.some(r=>r.type==='inbound-rtp'&&r.kind==='audio'&&r.packetsReceived>12 && r.totalAudioEnergy>0)
   && stats.some(r=>r.type==='outbound-rtp'&&r.kind==='audio'&&r.packetsSent>12)
}"""


def wait(page, condition, timeout=30000):
    until=time.monotonic()+timeout/1000
    while time.monotonic()<until:
        if page.evaluate(condition):
            return
        page.wait_for_timeout(150)
    raise AssertionError("Timed out: "+condition[:90])


def loopback_stun():
    """Only for hosts without a LAN adapter. Return the real local UDP port
    to Chromium, on loopback, without any external ICE service."""
    udp=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
    udp.bind(("127.0.0.1",0))
    def serve():
        while True:
            try:
                packet,peer=udp.recvfrom(1500)
                if packet[:2]!=b"\x00\x01" or len(packet)<20:
                    continue
                ip=socket.inet_aton(peer[0])
                attr=struct.pack("!HHHH",1,8,1,peer[1])+ip
                attr+=struct.pack("!HHHH",32,8,1,peer[1]^0x2112)
                attr+=bytes(a^b for a,b in zip(ip,packet[4:8]))
                udp.sendto(struct.pack("!HH",257,len(attr))+packet[4:20]+attr,peer)
            except OSError:
                return
    threading.Thread(target=serve,daemon=True).start()
    return udp


def check(pl, online):
    pin = str(secrets.randbelow(10**8)).zfill(8)
    key = secrets.token_hex(16) if online else ""
    seed = hashlib.sha256(f"arsal7|{pin}|{key}".encode()).hexdigest()
    endpoint = os.environ.setdefault("PAIGHAAM_RELAY", "http://127.0.0.1:8787/v1/sync")
    attempts, errors, sent = [], [], []
    phone = None
    udp=loopback_stun() if os.getenv("VOICE_LOOPBACK") else None
    if not online:
        phone = subprocess.Popen(["java", "-cp", sys.argv[1], "edu.paighaam.LanCheckKt", "127.0.0.1", pin],
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        assert phone.stdout.readline().strip() == "ready"

    def exchange(raw):
        data=json.loads(raw)
        assert seed not in raw and "Pixel test" not in raw and "v=0" not in raw
        if data["send"]:
            sent.append(len(data["send"]))
        if online:
            request=urllib.request.Request(endpoint, raw.encode(), {"Content-Type":"application/json"})
            with urllib.request.urlopen(request,timeout=12) as response:
                return json.load(response)
        phone.stdin.write(raw+"\n")
        phone.stdin.flush()
        return json.loads(phone.stdout.readline())

    async def no_radio(*args):
        return []

    async def local(*args):
        return [("abcde123","127.0.0.1")] if not online else []

    run.MESH=mesh.Mesh(no_radio,local)
    server=run.ThreadingHTTPServer(("127.0.0.1",0),run.Handler)
    run.HOST="%s:%d"%server.server_address
    run.ORIGIN="http://"+run.HOST
    server.loop=asyncio.new_event_loop()
    threading.Thread(target=server.loop.run_forever,daemon=True).start()
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pl.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),
        args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream",
              "--allow-loopback-in-peer-connection","--disable-features=WebRtcHideLocalIpsWithMdns"])
    laptop=browser.new_page()
    mobile=browser.new_page(viewport={"width":390,"height":795})
    for page in [laptop,mobile]:
        probe=PROBE.replace("super(cfg);","super(cfg);this.requested=cfg;")
        if udp:
            # Emulate a local host candidate on loopback-only CI. The browser
            # still creates real UDP sockets, negotiates and streams both ways.
            probe=probe.replace("super(cfg);","super({iceServers:[{urls:'stun:127.0.0.1:%d'}]});" % udp.getsockname()[1])
            if not online:
                probe=probe.replace(" addTrack(", """
 get localDescription(){
   const d=super.localDescription;
   return d&&{type:d.type,sdp:d.sdp.replace(/typ srflx raddr 0.0.0.0 rport 0/g,'typ host')};
 }
 addTrack(""")
        page.add_init_script(probe)
        page.on("pageerror",lambda e:errors.append(str(e)))
    try:
        laptop.on("request",lambda r:attempts.append(1) if r.url.endswith("/api/relay") else None)
        laptop.goto(run.ORIGIN+"/field.html")
        laptop.fill("#pin",pin)
        if online:
            laptop.check("#online")
            laptop.fill("#key",key)
        else:
            laptop.check("#testLocal")
        laptop.click("#scan")
        wait(laptop,"!document.getElementById('scan').disabled")
        laptop.click("#voiceCalls")
        mobile.expose_function("sendSnapshot",exchange)
        cfg=dict(me="abcde123",name="Pixel test",seed=seed,online=online)
        mobile.add_init_script("""window.CallBridge={
          config:()=>JSON.stringify("""+json.dumps(cfg)+"""),
          exchange:raw=>window.sendSnapshot(raw).then(window.voiceReply),
          leave:()=>{},route:()=>{}
        }""")
        mobile.goto(run.ORIGIN+"/voice/index.html")
        dial="[data-el=dial]"
        end="[data-el=end]"
        answer="[data-el=answer]"
        for page in [laptop,mobile]:
            wait(page,"document.querySelector('[data-el=dial]')?.disabled===false",timeout=30000)
        assert "Pixel test" in laptop.inner_text("[data-el=target]")
        laptop.click(dial)
        mobile.wait_for_selector(answer,timeout=20000)
        assert not mobile.evaluate("voiceTracks.length")
        mobile.click(end)
        wait(laptop,"document.querySelector('[data-el=state]').textContent==='Declined'",timeout=20000)
        assert laptop.evaluate("voiceTracks.every(t=>t.readyState==='ended')")
        mobile.click(dial)
        laptop.click(answer,timeout=20000)
        for page in [mobile,laptop]:
            wait(page,HAS_AUDIO,timeout=42000)
            assert page.evaluate("document.querySelector('[data-el=audio]').paused===false")
            assert page.evaluate("pcs.at(-1).requested.iceServers.length") == int(online)
        if os.environ.get("VOICE_PREVIEW"):
            for k,p in enumerate([mobile,laptop]):
                p.screenshot(path=os.environ["VOICE_PREVIEW"]+str(k)+".png")
        mobile.click("[data-el=mute]")
        assert not mobile.evaluate("voiceTracks.at(-1).enabled")
        mobile.click("[data-el=mute]")
        assert mobile.evaluate("voiceTracks.at(-1).enabled")
        laptop.click(end)
        for page in [laptop,mobile]:
            wait(page,"voiceTracks.every(t=>t.readyState==='ended')",timeout=10000)
            assert page.locator(".recent").count()==2
            assert page.locator(".vc").evaluate("v=>v.scrollWidth<=v.clientWidth+1")
        assert bool(attempts)==online and sent and not errors, (attempts,sent,errors)
        print("PASS", "online" if online else "offline", "· invitation, decline, reverse dial, real two-way RTP, mute, end and mic release",flush=True)
    except Exception:
        print("Errors",errors,"envelopes",sent)
        for p in [laptop,mobile]:
            print(p.locator(".vc").all_inner_texts(),p.evaluate("(window.pcs||[]).map(p=>[p.connectionState,p.iceConnectionState,p.signalingState])"))
        raise
    finally:
        browser.close()
        if udp:udp.close()
        if phone:
            phone.stdin.close()
            phone.wait(timeout=10)
        server.shutdown()
        server.server_close()
        server.loop.call_soon_threadsafe(server.loop.stop)


if __name__=="__main__":
    with patch.object(mesh,"NETWORKS",[ipaddress.ip_network("127.0.0.1/32")]),sync_playwright() as pl:
        if "--online" not in sys.argv:
            check(pl,False)
        if "--offline" not in sys.argv:
            check(pl,True)
