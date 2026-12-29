"""python tests/mesh_bridge.py <JVM classpath> · requires the Kotlin test jar."""
import asyncio
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from desktop.mesh import Mesh, tag, PREFIX

async def verify():
    p=await asyncio.create_subprocess_exec('java','-cp',sys.argv[1],'edu.paighaam.MeshCheckKt',
        stdin=asyncio.subprocess.PIPE,stdout=asyncio.subprocess.PIPE)
    async def line(b):
        p.stdin.write(b)
        await p.stdin.drain()
        return (await p.stdout.readline()).decode().strip()
    async def ble(pin):return [('B','B',-45)]
    async def lan(pin,hint):return []
    async def exchange(proto,peer,data,hops):
        return await line(peer.encode()+data)
    try:
        assert (await p.stdout.readline()).decode().strip()==PREFIX+tag("12345678")+"c070"
        m=Mesh(ble,lan,exchange)
        args=dict(pin="12345678",action="scan")
        snap=await m.handle(args)
        assert all(v['online'] for v in snap['nodes'].values()),snap
        args.update(action="send",id="0000000000000001",text="پیغام from A",dest="C",mode="via")
        for _ in range(2):
            resp=(await m.handle(args))['results'][0]
            assert resp['ok'] and resp['route']=='ABC',resp
        assert (await line(b'history\n')).count('پیغام')==1
        args.update(action="sos",id="0000000000000002",text="SOS · Drill")
        result=(await m.handle(args))['results']
        assert [r['route'] for r in result if r['ok']]==['AB','ABC','ABCD','ABCDE'],result
        assert (await line(b'history\n')).count('SOS')==4
        assert await line(b'pause\n')=='paused'
        snap=await m.handle(dict(args,action="scan"))
        assert snap['nodes']['B']['paused'] and not snap['nodes']['C']['online']
        print('PASS · Kotlin/desktop discovery, 2–4 hops, Urdu, duplicate suppression, SOS and manual pause')
    finally:
        p.stdin.close()
        await p.wait()
if __name__=='__main__':asyncio.run(asyncio.wait_for(verify(),30))
