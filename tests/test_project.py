"""Run with python -m unittest discover -s tests -v. No radios or phones needed."""
import asyncio
import http.client
import json
from pathlib import Path
import threading
import unittest
from unittest.mock import AsyncMock, patch

import run
from desktop import transport as tx
from desktop.routing import SCENARIOS, solve, build_routes, dijkstra

DATA = {"mode":"auto", "ip":"192.168.1.22", "code":"12345678", "text":"اسلام علیکم · Hello 🌍"}
PACKET = tx.prepare(DATA)[2]


class GraphTests(unittest.TestCase):
    def test_all_twelve_states(self):
        expected = {"mesh": {"00":None,"01":8,"10":5,"11":5},
                    "hybrid": {"000":None,"001":None,"010":None,"011":13,
                               "100":3,"101":3,"110":3,"111":3}}
        for mode, cases in expected.items():
            scenario=SCENARIOS[mode]
            for bits, delay in cases.items():
                with self.subTest(mode=mode,bits=bits):
                    result=solve(scenario,bits)
                    self.assertEqual(result["delay"],delay)
                    path=result["path"]
                    if delay is None:
                        self.assertFalse(path)
                        continue
                    self.assertEqual(path[0],"A")
                    self.assertEqual(path[-1],scenario["target"])
                    self.assertEqual(len(path),len(set(path)))
                    weight={(a,b):cost for a,b,cost,k in scenario["links"] if bits[k]=="1"}
                    self.assertEqual(sum(weight[link] for link in zip(path,path[1:])),delay)

    def test_generated_diagrams_match_python(self):
        self.assertEqual((run.WEB/"routing.js").read_text(),build_routes())

    def test_cheaper_multihop(self):
        graph={"A":[("B",8),("C",2)],"B":[],"C":[("B",1)]}
        self.assertEqual(dijkstra(graph,"A","B")["path"],["A","C","B"])

    def test_reject_negative_delay(self):
        bad=dict(SCENARIOS["mesh"],links=[("A","B",-1,0)])
        with self.assertRaises(ValueError):solve(bad,"11")


class ValidationTests(unittest.TestCase):
    def test_reject_invalid_input(self):
        for key, value in [("mode","test"),("ip","127.0.0.1"),("ip","example.com"),("ip","8.8.8.8"),
                           ("code","123"),("code","abcdefgh"),("id","z"*16),("text","   "),("text","😎"*61)]:
            with self.subTest(key=key,value=value),self.assertRaises(ValueError):
                tx.prepare({**DATA,key:value})

    def test_utf8_boundary(self):
        tx.prepare(dict(DATA,text="🌍"*60))

    def test_reject_false_receipt(self):
        for code in ["Dwrong","R"+PACKET["id"],"F"+PACKET["id"],""]:
            with self.assertRaises(tx.Unconfirmed):tx.verify(code,PACKET)

    def test_bad_session(self):
        with self.assertRaises(tx.Rejected):tx.verify("X"+PACKET["id"],PACKET)


class TransportTests(unittest.IsolatedAsyncioTestCase):
    async def test_auto_prefers_direct(self):
        tcp,ble=AsyncMock(),AsyncMock()
        result=await tx.transmit(DATA,tcp,ble)
        self.assertTrue(result["ok"])
        self.assertEqual(result["route"],"A → C")
        ble.assert_not_awaited()

    async def test_auto_fallback_preserves_message_id(self):
        tcp,ble=AsyncMock(side_effect=tx.Unconfirmed()),AsyncMock()
        result=await tx.transmit(DATA,tcp,ble)
        self.assertTrue(result["ok"])
        self.assertEqual(result["route"],"A → B → C")
        self.assertEqual(tcp.await_args.args[1],ble.await_args.args[0])

    async def test_rejection_doesnt_send_elsewhere(self):
        ble=AsyncMock()
        result=await tx.transmit(DATA,AsyncMock(side_effect=tx.Rejected("Rejected")),ble)
        self.assertFalse(result["ok"])
        ble.assert_not_awaited()

    async def test_failed_delivery_is_not_reported_as_delivered(self):
        fail=AsyncMock(side_effect=tx.Unconfirmed("No receipt"))
        result=await tx.transmit(DATA,fail,fail)
        self.assertFalse(result["ok"])
        self.assertFalse(result["route"])

    async def test_relay_only_is_a_different_destination(self):
        ble=AsyncMock()
        result=await tx.transmit(dict(DATA, mode="bluetooth", ip=""),AsyncMock(),ble)
        self.assertEqual(ble.await_args.args[0]["to"],"relay")
        self.assertEqual(result["route"],"A → B")

    async def test_ble_fragmentation_and_pending(self):
        client=AsyncMock()
        client.read_gatt_char.side_effect=[b"W",b"D"+PACKET["id"].encode()]
        await tx.write_ble(client,PACKET)
        chunks=[call.args[1] for call in client.write_gatt_char.await_args_list]
        self.assertTrue(all(len(piece)<=20 for piece in chunks))
        self.assertEqual(json.loads(b"".join(chunks)),PACKET)
        self.assertTrue(all(call.kwargs["response"] for call in client.write_gatt_char.await_args_list))

    async def test_real_tcp_loopback(self):
        async def peer(reader,writer):
            data=json.loads(await reader.readline())
            writer.write(("D"+data["id"]+"\n").encode())
            await writer.drain()
            writer.close()
            await writer.wait_closed()
        server=await asyncio.start_server(peer,"127.0.0.1",0)
        async with server:
            await tx.direct("127.0.0.1",PACKET,server.sockets[0].getsockname()[1])


class DesktopTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server=run.ThreadingHTTPServer(("127.0.0.1",0),run.Handler)
        cls.server.loop=asyncio.new_event_loop()
        cls.loop_thread=threading.Thread(target=cls.server.loop.run_forever,daemon=True)
        cls.loop_thread.start()
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        cls.server.loop.call_soon_threadsafe(cls.server.loop.stop)
        cls.loop_thread.join()
        cls.server.loop.close()

    def request(self,method,url,headers=None):
        conn=http.client.HTTPConnection(*self.server.server_address,timeout=5)
        conn.request(method,url,headers={"Host":run.HOST,**(headers or {})})
        reply=conn.getresponse()
        data=reply.read()
        conn.close()
        return reply.status,data

    def test_all_local_assets_and_session(self):
        for path in run.FILES:
            status,body=self.request("GET",path)
            self.assertEqual(status,200)
            self.assertGreater(len(body),0)
        status,body=self.request("GET","/api/session")
        self.assertEqual(json.loads(body)["token"],run.TOKEN)

    def test_seek_and_invalid_range(self):
        status, part = self.request("GET", "/intro.mp4", {"Range":"bytes=7-21"})
        self.assertEqual(status, 206)
        self.assertEqual(part, (run.WEB/"intro.mp4").read_bytes()[7:22])
        self.assertEqual(self.request("GET", "/intro.mp4", {"Range":"bytes=100-90"})[0],416)

    def test_browser_send_to_loopback_receiver(self):
        # A private IP is checked by prepare. Substitute only the final socket address.
        async def peer(reader, writer):
            packet=json.loads(await reader.readline())
            writer.write(("D"+packet["id"]+"\n").encode())
            await writer.drain()
            writer.close()
            await writer.wait_closed()
        loop=self.server.loop
        server=asyncio.run_coroutine_threadsafe(asyncio.start_server(peer,"127.0.0.1",0),loop).result(5)
        async def local(ip,packet):
            await tx.direct("127.0.0.1",packet,server.sockets[0].getsockname()[1])
        async def send(payload):
            return await tx.transmit(payload,tcp=local)
        conn=http.client.HTTPConnection(*self.server.server_address,timeout=5)
        headers={"Host":run.HOST,"Origin":run.ORIGIN,"X-Session":run.TOKEN,"Content-Type":"application/json"}
        try:
            with patch.object(run,"transmit",send):
                conn.request("POST","/api/send",json.dumps(DATA),headers)
                reply=conn.getresponse()
                body=json.loads(reply.read())
                self.assertEqual(reply.status,200)
                self.assertTrue(body["ok"])
                self.assertEqual(body["route"],"A → C")
        finally:
            conn.close()
            loop.call_soon_threadsafe(server.close)
            asyncio.run_coroutine_threadsafe(server.wait_closed(),loop).result(5)

    def test_browser_graph_analysis(self):
        headers={"Host":run.HOST,"Origin":run.ORIGIN,"X-Session":run.TOKEN,"Content-Type":"application/json"}
        self.assertEqual(self.request("GET","/messages.html?network=hybrid")[0],200)
        self.assertEqual(self.request("POST","/api/graph")[0],403)
        graph=dict(nodes=[dict(id=i,on=True) for i in "AB"],edges=[dict(a="A",b="B",delay=6,cost=2,on=True)],start="A",end="B")
        conn=http.client.HTTPConnection(*self.server.server_address,timeout=5)
        conn.request("POST","/api/graph",json.dumps(graph),headers)
        reply=conn.getresponse()
        result=json.loads(reply.read())
        conn.close()
        self.assertEqual(reply.status,200)
        self.assertEqual(result["dijkstra"]["delay"],6)
        self.assertEqual(result["kruskal"]["cost"],2)

    def test_device_map_to_mesh(self):
        from desktop import mesh
        async def ble(pin):return [('11112222','phone',-42)]
        async def lan(pin,hint):return []
        async def radio(kind,peer,raw,hops):
            frame=json.loads(raw)
            self.assertEqual(kind,'ble')
            self.assertEqual(frame['r'], 'A.11112222' if hops==1 else 'A.11112222.99998888')
            data='D' if frame['k']=='msg' else ('P|11112222|80|0|UmVsYXk|999988883|0|' if hops==1 else 'P|99998888|75|1|VGFyZ2V0||0|')
            return data+mesh.mac('12345678',frame['s']+'|'+data)
        self.assertEqual(self.request('GET','/field.html')[0],200)
        self.assertEqual(self.request('POST','/api/mesh')[0],403)
        headers={"Host":run.HOST,"Origin":run.ORIGIN,"X-Session":run.TOKEN,"Content-Type":"application/json"}
        with patch.object(run,'MESH',mesh.Mesh(ble,lan,radio)):
            for action in ('scan','send'):
                payload=dict(pin='12345678',action=action,dest='99998888',mode='via:11112222',id='1234567890abcdef',text='API test')
                conn=http.client.HTTPConnection(*self.server.server_address,timeout=5)
                conn.request("POST","/api/mesh",json.dumps(payload),headers)
                reply=conn.getresponse()
                result=json.loads(reply.read())
                conn.close()
                self.assertEqual(reply.status,200)
                self.assertTrue(result['nodes']['99998888']['online'])
                if action=='send':
                    self.assertTrue(result['results'][0]['ok'])
                    self.assertEqual(result['results'][0]['route'],['A','11112222','99998888'])

    def test_invalid_request_blocked(self):
        self.assertEqual(self.request("POST","/api/send")[0],403)
        self.assertEqual(self.request("GET","/api/session",{"Host":"anything"})[0],403)
        self.assertEqual(self.request("GET","/../run.py")[0],404)
