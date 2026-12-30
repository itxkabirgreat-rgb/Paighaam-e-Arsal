import asyncio
import json
from pathlib import Path
import shutil
import subprocess
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from desktop import mesh

PIN='12345678'
MID='1234567890abcdef'
SEND=dict(pin=PIN,action='send',dest='ccdd0012',text='hello',id=MID)
SCAN=dict(pin=PIN,action='scan')

def edge(a,b,cost,kind='ble'):
    return dict(a=a,b=b,cost=cost,type=kind,on=True)

class Network:
    """Keep discovery and receipt processing real. Supply a small radio topology."""
    def __init__(self):
        self.local=[('bb110000','relay',-42)]
        self.ips=[]
        self.rows={'bb110000':'P|bb110000|80|0|UmVsYXk|ccdd00123|0|',
                   'ccdd0012':'P|ccdd0012|75|1|VGFyZ2V0||0|'}
        self.fail=set()
        self.sent=[]
        self.m=mesh.Mesh(self.ble,self.lan,self.send)

    async def ble(self,pin):return self.local
    async def lan(self,pin,hint):return self.ips
    async def send(self,kind,peer,raw,hops):
        p=json.loads(raw)
        if p['k']=='probe':
            if (kind,p['r']) in self.fail:raise TimeoutError()
            result=self.rows[p['r'].split('.')[-1]]
        else:
            self.sent.append((kind,p['r'],p['i']))
            if (kind,p['r']) in self.fail:raise TimeoutError()
            result='D'
        return result+mesh.mac(PIN,p['s']+'|'+result)

class TestRouting(unittest.TestCase):
    def test_ties_and_battery(self):
        edges=[edge('A','B',2),edge('B','C',3),edge('A','C',5)]
        nodes={'B':{'battery':29},'C':{'battery':10}}
        self.assertEqual(mesh.routes(edges,nodes,'C',smart=False)[0]['route'],list('AC'))
        self.assertEqual(mesh.routes(edges,nodes,'C',mode='via:B')[0]['cost'],9)
        self.assertEqual(mesh.routes(edges,nodes,'C',mode='direct')[0]['cost'],5)
        self.assertEqual([mesh.battery_penalty(n,True) for n in (None,30,29,15,14)],[0,0,4,4,9])

    def test_loop_free_and_pause(self):
        edges=[edge('A','B',1),edge('B','C',1),edge('C','B',1),edge('C','D',1)]
        self.assertEqual(mesh.breadth(edges,{}),list('BCD'))
        self.assertEqual([p['route'] for p in mesh.routes(edges,{},'D')],[list('ABCD')])
        self.assertFalse(mesh.routes(edges,{'B':{'paused':True}},'D'))

    def test_user_selected_relay(self):
        edges=[edge('A','B',1),edge('B','D',8),edge('A','C',2),edge('C','D',2)]
        self.assertEqual(mesh.routes(edges,{},'D','via:C')[0]['route'],list('ACD'))
        self.assertEqual(mesh.routes(edges,{},'D','via:B')[0]['route'],list('ABD'))
        self.assertEqual(mesh.routes(edges,{},'C','via:C'),[])

    def test_matching_receipt_only(self):
        _,proof=mesh.packet(PIN,MID,'ABC','msg','hello')
        answer='D'+mesh.mac(PIN,proof+'|D')
        self.assertEqual(mesh.check_reply(PIN,proof,answer),'D')
        for msg in (answer[:-1],answer+'X','X','D'+'ü'*11):
            with self.assertRaises(mesh.LinkFailure):mesh.check_reply(PIN,proof,msg)
        with self.assertRaises(mesh.LinkFailure):mesh.check_reply('01234567',proof,answer)

    def test_lan_discovery(self):
        query='PEA5|'+mesh.tag(PIN)+'|ab00ab00ab00'
        ip='192.168.1.75'
        prefix=query+'|ccdd0012|'+ip
        raw=(prefix+'|'+mesh.mac(PIN,prefix)).encode()
        self.assertEqual(mesh.lan_candidate(PIN,query,raw,ip),('ccdd0012',ip))
        self.assertIsNone(mesh.lan_candidate(PIN,query,raw,'192.168.1.12'))
        self.assertIsNone(mesh.lan_candidate(PIN,query+'1',raw,ip))
        self.assertIsNone(mesh.lan_candidate('98765432',query,raw,ip))

    @unittest.skipUnless(shutil.which('node'),'Node required for browser comparison')
    def test_preview_internet_is_a_fallback_only(self):
        graph=dict(nodes={n:dict(online=True,battery=5) for n in 'BCD'},
                   edges=[edge('A','B',9),edge('B','C',9),edge('C','D',9),
                          edge('A','D',25,'net'),edge('A','C',25,'net')])
        script="const f=require('./web/field.js'),g=JSON.parse(process.argv[1]);console.log(JSON.stringify(['auto','net','via:C','direct'].map(m=>f(g,'D',m))))"
        result=subprocess.check_output(['node','-e',script,json.dumps(graph)],cwd=Path(__file__).resolve().parents[1])
        auto,online,via,direct=json.loads(result)
        self.assertEqual([p['kinds'] for p in auto],[['ble','ble','ble'],['net']])
        self.assertEqual(online,[auto[-1]])
        self.assertFalse(via or direct)
        # With equal costs and the same relays, prefer local Wi-Fi on the second hop too.
        edges=[edge('A','B',1,'wifi'),edge('B','C',1,'ble'),edge('B','C',1,'wifi')]
        self.assertEqual(mesh.routes(edges,graph['nodes'],'C')[0]['kinds'],['wifi','wifi'])

    @unittest.skipUnless(shutil.which('node'),'Node required for browser comparison')
    def test_ui_matches_desktop(self):
        checks=[]
        expected=[]
        for battery in (None,9,29,48):
            nodes={n:dict(online=True,battery=battery) for n in 'BCD'}
            for direct in (1,5,7):
                edges=[edge('A','B',2),edge('B','C',3),edge('C','B',2),
                       edge('C','D',2),edge('A','C',direct),edge('A','C',1,'wifi')]
                for dest in 'BCD':
                    for mode in ('auto','wifi','via:B','via:C','via:D','via:E','ble','direct'):
                        for smart in (True,False):
                            checks.append([dict(nodes=nodes,edges=edges),dest,mode,smart])
                            expected.append(mesh.routes(edges,nodes,dest,mode,smart))
        js="const f=require('./web/field.js'); console.log(JSON.stringify(JSON.parse(require('fs').readFileSync(0,'utf8')).map(args=>f(...args))))"
        result=subprocess.check_output(['node','-e',js],input=json.dumps(checks).encode(),cwd=Path(__file__).resolve().parents[1])
        self.assertEqual(json.loads(result),expected)

class TestMesh(unittest.IsolatedAsyncioTestCase):
    async def test_indirect_discovery_and_loss(self):
        net=Network()
        r=await net.m.handle(SEND)
        self.assertTrue(r['results'][0]['ok'])
        self.assertEqual(net.sent,[('ble','A.bb110000.ccdd0012',MID)])
        net.rows['bb110000']='P|bb110000|80|0|UmVsYXk|ccdd00123|1|'
        r=await net.m.handle(SCAN)
        self.assertTrue(r['nodes']['bb110000']['paused'])
        self.assertFalse(r['nodes']['ccdd0012']['online'])
        self.assertIn('now paused',r['nodes']['ccdd0012']['reason'])
        self.assertTrue(r['nodes']['ccdd0012']['lastSeen'])
        net.local=[]
        r=await net.m.handle(dict(SCAN,pin='00000000'))
        self.assertNotIn('ccdd0012',r['nodes'])

    async def test_cheap_wifi_force_relay_and_battery(self):
        net=Network()
        net.ips=[('ccdd0012','192.168.1.10')]
        net.local.append(('ccdd0012','ccdd0012',-72))
        net.rows['bb110000']='P|bb110000|10|0|UmVsYXk|ccdd00123|0|'
        self.assertTrue((await net.m.handle(SEND))['results'][0]['ok'])
        self.assertEqual(net.sent[-1],('wifi','A.ccdd0012',MID))
        await net.m.handle(dict(SEND,mode='via:bb110000'))
        self.assertEqual(net.sent[-1],('ble','A.bb110000.ccdd0012',MID))
        await net.m.handle(dict(SEND,mode='ble'))
        self.assertEqual(net.sent[-1],('ble','A.ccdd0012',MID))
        await net.m.handle(dict(SEND,mode='ble',smart=False))
        self.assertEqual(net.sent[-1],('ble','A.bb110000.ccdd0012',MID))

    async def test_retry_keeps_id(self):
        net=Network()
        net.ips=[('ccdd0012','192.168.1.10')]
        await net.m.handle(SCAN)
        net.fail.add(('wifi','A.ccdd0012'))
        r=(await net.m.handle(SEND))['results'][0]
        self.assertTrue(r['ok'])
        self.assertEqual(net.sent,[('wifi','A.ccdd0012',MID),('ble','A.bb110000.ccdd0012',MID)])
        self.assertIn('timed out',r['attempts'][0]['error'])

    async def test_duplicate_ids_and_validation(self):
        net=Network()
        net.local.append(('bb110000','Other',-42))
        r=await net.m.handle(SEND)
        self.assertIn('Duplicate',r['nodes']['bb110000']['reason'])
        self.assertFalse(r['results'][0]['ok'])
        self.assertFalse(net.sent)
        for bad in [dict(pin=''),dict(dest='BC'),dict(ip='8.8.8.8'),dict(text='🌙'*61),dict(mode='unknown')]:
            with self.assertRaises(ValueError):await net.m.handle(dict(SEND,**bad))

    async def test_ble_frame_and_read(self):
        writes=[]
        class Client:
            def __init__(self,*a,**k):self.replies=[b'W',b'answer']
            async def __aenter__(self):return self
            async def __aexit__(self,*a):pass
            async def write_gatt_char(self,u,b,response):
                assert u==mesh.WRITE and response and 1<=len(b)<=20
                writes.append(b)
            async def read_gatt_char(self,u,use_cached):
                assert u==mesh.READ and not use_cached
                return self.replies.pop(0)
        class Scanner:
            @staticmethod
            async def discover(**kw):
                room=mesh.tag(PIN)
                uuids=[mesh.PREFIX+room[:4]+'-'+room[4:]+'bb110000']
                return {'local':('phone',SimpleNamespace(service_uuids=uuids,rssi=-42))}
        raw,_=mesh.packet(PIN,MID,'ABC','msg','پیغام')
        with patch.dict(sys.modules,bleak=SimpleNamespace(BleakClient=Client,BleakScanner=Scanner)):
            self.assertEqual(await mesh.ble_discover(PIN),[('bb110000','phone',-42)])
            self.assertEqual(await mesh.ble_discover('87654321'),[])
            self.assertEqual(await mesh.exchange('ble','phone',raw,2),'answer')
        self.assertEqual(b''.join(writes),raw)

    async def test_transport_overrides_and_failed_bluetooth(self):
        net=Network()
        net.ips=[('ccdd0012','192.168.1.10')]
        net.local.append(('ccdd0012','phone',-45))
        net.fail.add(('ble','A.ccdd0012'))
        snap=await net.m.handle(SCAN)
        direct={e['type']:e for e in snap['edges'] if e['a']=='A' and e['b']=='ccdd0012'}
        self.assertFalse(direct['ble']['on'])
        self.assertIn('timed out',direct['ble']['reason'])
        self.assertTrue(direct['wifi']['on'])
        result=await net.m.handle(dict(SEND,prefs={'ccdd0012':'ble'}))
        self.assertEqual(result['results'][0]['kinds'],['ble','ble'])
        result=await net.m.handle(dict(SEND,prefs={'ccdd0012':'wifi'},mode='ble'))
        self.assertFalse(result['results'][0]['ok'])

    async def test_four_dual_radio_phones_and_no_duplicates(self):
        net=Network()
        ids=['a1234567','12345678','88224466','fff00000']
        net.local=[(n,n,-50) for n in ids]
        net.ips=[(n,'192.168.1.'+str(i+1)) for i,n in enumerate(ids)]
        net.rows={n:'P|'+n+'|85|1|'+mesh.encode('Mobile '+str(i))+'||0|' for i,n in enumerate(ids)}
        for radio in ('wifi','ble'):
            r=await net.m.handle(dict(SEND,action='sos',prefs={i:radio for i in ids}))
            self.assertEqual(len(r['nodes']),4)
            self.assertEqual([m['kinds'] for m in r['results']],[[radio]]*4)
        net.rows[ids[1]]=net.rows[ids[1]].replace(mesh.encode('Mobile 1'),mesh.encode('mobile 0'))
        r=await net.m.handle(SCAN)
        self.assertEqual(sum(n['online'] for n in r['nodes'].values()),3)
        self.assertIn('duplicate name',' '.join(r['issues']))

    async def test_duplicate_rename_keeps_original_owner(self):
        net=Network()
        net.local.append(('ccdd0012','phone',-44))
        await net.m.handle(SCAN)
        net.rows['bb110000']=net.rows['bb110000'].replace('UmVsYXk',mesh.encode('ＴＡＲＧＥＴ'))
        for _ in range(2):
            nodes=(await net.m.handle(SCAN))['nodes']
            self.assertTrue(nodes['ccdd0012']['online'])
            self.assertTrue(nodes['bb110000']['conflict'])
        net.rows['bb110000']=net.rows['bb110000'].replace(mesh.encode('ＴＡＲＧＥＴ'),mesh.encode('My phone'))
        self.assertTrue((await net.m.handle(SCAN))['nodes']['bb110000']['online'])
        result=await net.m.handle(dict(SCAN,laptop='MY PHONE'))
        self.assertTrue(result['nodes']['bb110000']['conflict'])

    async def test_wifi_neighbor_via_bluetooth(self):
        net=Network()
        net.rows['bb110000']=net.rows['bb110000'].replace('ccdd00123','ccdd0012w')
        r=await net.m.handle(SEND)
        self.assertTrue(r['results'][0]['ok'])
        self.assertEqual(r['results'][0]['kinds'],['ble','wifi'])
        self.assertFalse((await net.m.handle(dict(SEND,mode='ble')))['results'][0]['ok'])

    async def test_lan_rediscovery_requires_a_fresh_answer(self):
        net=Network()
        net.ips=[('ccdd0012','192.168.1.10')]
        net.local=[]
        await net.m.handle(SCAN)
        net.ips=[]
        self.assertTrue((await net.m.handle(SCAN))['nodes']['ccdd0012']['online'])
        net.fail.add(('wifi','A.ccdd0012'))
        self.assertFalse((await net.m.handle(SCAN))['nodes']['ccdd0012']['online'])
        self.assertEqual((await net.m.handle(dict(SCAN,pin='22223333')))['nodes'],{})

    async def test_transient_bluetooth_probe_failure(self):
        net=Network()
        calls=[]
        async def intermittent(*args):
            calls.append(args[0])
            if len(calls)==1:raise TimeoutError()
            return await net.send(*args)
        net.m.exchange=intermittent
        r=await net.m.handle(SCAN)
        self.assertTrue(r['nodes']['bb110000']['online'])
        self.assertTrue(any('Retrying once' in e['text'] for e in r['log']))

    async def test_missed_bluetooth_advertisement(self):
        net=Network()
        await net.m.handle(SCAN)
        windows=iter([[],net.local])
        async def scan(pin):return next(windows)
        net.m.ble=scan
        result=await net.m.handle(SCAN)
        self.assertTrue(result['nodes']['bb110000']['online'])
        self.assertTrue(any('missed the first scan' in entry['text'] for entry in result['log']))

    async def test_paged_bluetooth(self):
        requests=[]
        class Client:
            def __init__(self,*a,**k):self.pages=[b'W',b'+'+b'a'*19,b'+'+b'b'*19,b'W']
            async def __aenter__(self):return self
            async def __aexit__(self,*a):pass
            async def write_gatt_char(self,u,b,response):requests.append(b)
            async def read_gatt_char(self,*a,**k):return self.pages.pop(0)
        with patch.dict(sys.modules,bleak=SimpleNamespace(BleakClient=Client)):
            self.assertEqual(await mesh.exchange('ble','phone',b'raw',1),'a'*19+'b'*19+'W')
            self.assertEqual(requests,[b'raw',bytes([255,1]),bytes([255,2])])
