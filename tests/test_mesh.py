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
SEND=dict(pin=PIN,action='send',dest='C',text='hello',id=MID)
SCAN=dict(pin=PIN,action='scan')

def edge(a,b,cost,kind='ble'):
    return dict(a=a,b=b,cost=cost,type=kind,on=True)

class Network:
    """Keep discovery and receipt processing real. Supply a small radio topology."""
    def __init__(self):
        self.local=[('B','B',-42)]
        self.ips=[]
        self.rows={'B':'P50003000','C':'P4b100000'}
        self.fail=set()
        self.sent=[]
        self.m=mesh.Mesh(self.ble,self.lan,self.send)

    async def ble(self,pin):return self.local
    async def lan(self,pin,hint):return self.ips
    async def send(self,kind,peer,raw,hops):
        p=json.loads(raw)
        if p['k']=='probe':
            result=self.rows[p['r'][-1]]
        else:
            self.sent.append((kind,p['r'],p['i']))
            if (kind,p['r']) in self.fail:raise TimeoutError()
            result='D'
        return result+mesh.mac(PIN,p['s']+'|'+result)

class TestRouting(unittest.TestCase):
    def test_ties_and_battery(self):
        edges=[edge('A','B',2),edge('B','C',3),edge('A','C',5)]
        nodes={'B':{'battery':29},'C':{'battery':10}}
        self.assertEqual(mesh.routes(edges,nodes,'C',smart=False)[0]['route'],'AC')
        self.assertEqual(mesh.routes(edges,nodes,'C',mode='via')[0]['cost'],9)
        self.assertEqual(mesh.routes(edges,nodes,'C',mode='direct')[0]['cost'],5)
        self.assertEqual([mesh.battery_penalty(n,True) for n in (None,30,29,15,14)],[0,0,4,4,9])

    def test_loop_free_and_pause(self):
        edges=[edge('A','B',1),edge('B','C',1),edge('C','B',1),edge('C','D',1)]
        self.assertEqual(mesh.breadth(edges,{}),list('BCD'))
        self.assertEqual([p['route'] for p in mesh.routes(edges,{},'D')],['ABCD'])
        self.assertFalse(mesh.routes(edges,{'B':{'paused':True}},'D'))

    def test_matching_receipt_only(self):
        _,proof=mesh.packet(PIN,MID,'ABC','msg','hello')
        answer='D'+mesh.mac(PIN,proof+'|D')
        self.assertEqual(mesh.check_reply(PIN,proof,answer),'D')
        for msg in (answer[:-1],answer+'X','X','D'+'ü'*11):
            with self.assertRaises(mesh.LinkFailure):mesh.check_reply(PIN,proof,msg)
        with self.assertRaises(mesh.LinkFailure):mesh.check_reply('01234567',proof,answer)

    def test_lan_discovery(self):
        query='PEA3|'+mesh.tag(PIN)+'|ab00ab00ab00'
        ip='192.168.1.75'
        prefix=query+'|C|'+ip
        raw=(prefix+'|'+mesh.mac(PIN,prefix)).encode()
        self.assertEqual(mesh.lan_candidate(PIN,query,raw,ip),('C',ip))
        self.assertIsNone(mesh.lan_candidate(PIN,query,raw,'192.168.1.12'))
        self.assertIsNone(mesh.lan_candidate(PIN,query+'1',raw,ip))
        self.assertIsNone(mesh.lan_candidate('98765432',query,raw,ip))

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
                    for mode in ('auto','via','ble','direct'):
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
        self.assertEqual(net.sent,[('ble','ABC',MID)])
        net.rows['B']='P50003001'
        r=await net.m.handle(SCAN)
        self.assertTrue(r['nodes']['B']['paused'])
        self.assertFalse(r['nodes']['C']['online'])
        self.assertIn('now paused',r['nodes']['C']['reason'])
        self.assertTrue(r['nodes']['C']['lastSeen'])
        net.local=[]
        r=await net.m.handle(dict(SCAN,pin='00000000'))
        self.assertIsNone(r['nodes']['C']['lastSeen'])

    async def test_cheap_wifi_force_relay_and_battery(self):
        net=Network()
        net.ips=[('C','192.168.1.10')]
        net.local.append(('C','C',-72))
        net.rows['B']='P0a003000'
        self.assertTrue((await net.m.handle(SEND))['results'][0]['ok'])
        self.assertEqual(net.sent[-1],('wifi','AC',MID))
        await net.m.handle(dict(SEND,mode='via'))
        self.assertEqual(net.sent[-1],('ble','ABC',MID))
        await net.m.handle(dict(SEND,mode='ble'))
        self.assertEqual(net.sent[-1],('ble','AC',MID))
        await net.m.handle(dict(SEND,mode='ble',smart=False))
        self.assertEqual(net.sent[-1],('ble','ABC',MID))

    async def test_retry_keeps_id(self):
        net=Network()
        net.ips=[('C','192.168.1.10')]
        net.fail.add(('wifi','AC'))
        r=(await net.m.handle(SEND))['results'][0]
        self.assertTrue(r['ok'])
        self.assertEqual(net.sent,[('wifi','AC',MID),('ble','ABC',MID)])
        self.assertIn('timed out',r['attempts'][0]['error'])

    async def test_duplicate_ids_and_validation(self):
        net=Network()
        net.local.append(('B','Other',-42))
        r=await net.m.handle(SEND)
        self.assertIn('Duplicate',r['nodes']['B']['reason'])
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
                uuids=[mesh.PREFIX+mesh.tag(PIN)+'b030']
                return {'local':('phone',SimpleNamespace(service_uuids=uuids,rssi=-42))}
        raw,_=mesh.packet(PIN,MID,'ABC','msg','پیغام')
        with patch.dict(sys.modules,bleak=SimpleNamespace(BleakClient=Client,BleakScanner=Scanner)):
            self.assertEqual(await mesh.ble_discover(PIN),[('B','phone',-42)])
            self.assertEqual(await mesh.ble_discover('87654321'),[])
            self.assertEqual(await mesh.exchange('ble','phone',raw,2),'answer')
        self.assertEqual(b''.join(writes),raw)
