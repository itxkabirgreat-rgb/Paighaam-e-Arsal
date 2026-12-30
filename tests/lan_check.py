"""Run a Python → Kotlin LAN check against this computer only."""
import asyncio
import secrets
import ipaddress
from unittest.mock import patch
import sys
import socket
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from desktop import mesh

async def verify():
    ip="127.0.0.1"
    pin=str(10000000+secrets.randbelow(90000000))
    proc=await asyncio.create_subprocess_exec(
        'java','-cp',sys.argv[1],'edu.paighaam.LanCheckKt',ip,pin,
        stdin=asyncio.subprocess.PIPE,stdout=asyncio.subprocess.PIPE)
    try:
        assert await proc.stdout.readline()==b'ready\n'
        query='PEA5|'+mesh.tag(pin)+'|'+secrets.token_hex(6)
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as sock:
            sock.setblocking(False)
            loop=asyncio.get_running_loop()
            await loop.sock_sendto(sock,query.encode(),(ip,mesh.PORT))
            raw,peer=await loop.sock_recvfrom(sock,160)
            assert mesh.lan_candidate(pin,query,raw,peer[0])==('abcde123',ip)
        async def empty(*_):return []
        m=mesh.Mesh(empty,empty)
        args=dict(action="send",dest="abcde123",pin=pin,ip=ip,id="cdef123456789abc",text="LAN پیغام")
        for _ in range(2):
            r=(await m.handle(args))['results'][0]
            assert r['ok'] and r['route']==['A','abcde123'] and r['kinds']==['wifi'],r
        proc.stdin.close()
        assert args['text'] in (await proc.stdout.readline()).decode()
        assert await proc.wait()==0
        print("PASS · loopback UDP discovery, TCP probe, text receipt and duplicate filtering")
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()

if __name__=='__main__':
    with patch.object(mesh,"NETWORKS",[ipaddress.ip_network("127.0.0.1/32")]):
        asyncio.run(asyncio.wait_for(verify(),20))
