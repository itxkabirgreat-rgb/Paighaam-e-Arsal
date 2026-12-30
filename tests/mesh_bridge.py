"""python tests/mesh_bridge.py <JVM classpath> · requires the Kotlin test jar."""
import asyncio
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from desktop.mesh import Mesh, tag, PREFIX, packet, check_reply

async def verify():
    p=await asyncio.create_subprocess_exec('java','-cp',sys.argv[1],'edu.paighaam.MeshCheckKt',
        stdin=asyncio.subprocess.PIPE,stdout=asyncio.subprocess.PIPE)
    async def line(b):
        p.stdin.write(b)
        await p.stdin.drain()
        return (await p.stdout.readline()).decode().strip()
    async def ble(pin):return [('00000001','00000001',-45)]
    async def lan(pin,hint):return []
    async def exchange(proto,peer,data,hops):
        return await line(peer.encode()+data)
    try:
        ids=[f'{i:08d}' for i in range(1,7)]
        room=tag('12345678')
        assert (await p.stdout.readline()).decode().strip()==PREFIX+room[:4]+'-'+room[4:]+ids[0]
        m=Mesh(ble,lan,exchange)
        args=dict(pin="12345678",action="scan",laptop='My PC')
        snap=await m.handle(args)
        assert len(snap['nodes'])==6 and all(v['online'] for v in snap['nodes'].values()),snap
        args.update(action="send",id="0000000000000001",text="پیغام from laptop",dest=ids[1],mode="via:"+ids[0])
        for _ in range(2):
            resp=(await m.handle(args))['results'][0]
            assert resp['ok'] and resp['route']==['A']+ids[:2],resp
        history=await line(b'history\n')
        assert history.count('پیغام')==1 and 'My PC → Phone 1 → Phone 2' in history,history
        args.update(action="sos",id="0000000000000002",text="SOS · Drill")
        result=(await m.handle(args))['results']
        assert [r['route'] for r in result if r['ok']]==[['A']+ids[:n] for n in range(1,7)],result
        assert (await line(b'history\n')).count('SOS')==6
        mid=await line(b'reply\n')
        received=(await m.handle(dict(args,action='scan')))['incoming']
        assert received==[dict(id=mid,text='Received · شکریہ',source=ids[-1],route=ids[::-1]+['A'])],received
        ack=await m.handle(dict(args,action='ack',acks={ids[-1]:mid}))
        assert ack['confirmed']==[ids[-1]]
        assert not (await m.handle(dict(args,action='scan')))['incoming']
        raw,proof=packet(args['pin'],'1122334455667788',['A']+ids[:2],'msg','mixed route',
                         ['My PC','Phone 1','Phone 2'],['ble','wifi'])
        assert check_reply(args['pin'],proof,await line(ids[0].encode()+raw))=='D'
        assert 'mixed route' in await line(b'history\n')
        assert await line(ids[0].encode()+raw.replace(b'"bw"',b'"bb"'))=='X'
        assert await line(b'waiting\n')=='false'
        intended='f0001234'
        mid=await line(b'targeted\n')
        wrong=await m.handle(dict(args,action='scan',desk='ff001234'))
        assert not wrong['incoming']
        q=dict(args,action='scan',desk=intended)
        right=await m.handle(q)
        assert right['incoming'][0]['id']==mid
        assert right['incoming'][0]['kinds']==['ble']*6
        assert right['nodes'][ids[-1]]['wifiDbm']==-51 and right['nodes'][ids[-1]]['hotspot']
        assert await line(b'desktops\n')=='2'
        raw,_=packet(q['pin'],'1122334455667788',['A',ids[0]],'probe','',['PC','P'],['ble'],intended)
        assert await line(ids[0].encode()+raw.replace(intended.encode(),b'eeee0000'))=='X'
        ack=await m.handle(dict(q,action='ack',acks={ids[-1]:mid}))
        assert ack['confirmed']==[ids[-1]]
        path=await line(b'receipt\n')
        assert 'Phone 6 → Phone 5' in path and 'My PC' in path and path.count('Bluetooth')==6,path
        assert await line(b'pause\n')=='paused'
        snap=await m.handle(q)
        assert snap['nodes'][ids[0]]['paused'] and not snap['nodes'][ids[1]]['online']
        print('PASS · Kotlin/desktop discovery, 6 hops, phone replies, Urdu, duplicate suppression, SOS and manual pause')
    finally:
        p.stdin.close()
        await p.wait()
if __name__=='__main__':asyncio.run(asyncio.wait_for(verify(),30))
