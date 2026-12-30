"""Exercise Windows BLE session reuse and idle cleanup without a physical radio."""
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from desktop.sessions import Sessions, wlan
from desktop import mesh


class LinkTests(unittest.IsolatedAsyncioTestCase):
    async def test_reuse_disconnect_recovery_and_idle(self):
        opened = []

        class FakeClient:
            def __init__(self, peer, timeout):
                opened.append(self)
                self.is_connected = False

            async def connect(self):
                self.is_connected = True

            async def disconnect(self):
                self.is_connected = False

        async def request(client):
            return client.is_connected

        async def failed(client):
            raise TimeoutError

        pool = Sessions()
        peer = SimpleNamespace(address="device")
        with patch.dict(sys.modules, bleak=SimpleNamespace(BleakClient=FakeClient)):
            for _ in range(2):
                self.assertTrue(await pool.exchange("desk", peer, request))
            self.assertEqual(len(opened), 1)
            self.assertEqual(pool.connected(), {"desk": peer})
            with self.assertRaises(TimeoutError):
                await pool.exchange("desk", peer, failed)
            self.assertFalse(opened[0].is_connected)
            self.assertTrue(await pool.exchange("desk", peer, request))
            self.assertEqual(len(opened), 2)
            device, client, t = pool.live["desk"]
            pool.live["desk"] = device, client, t - 100
            await pool.clean()
            self.assertFalse(client.is_connected)
            self.assertFalse(pool.connected())

    def test_wire_telemetry(self):
        row = 'P|0000beef|50|1|UGhvbmU||0|1234567890abcdef~b|h,-57'
        node, _, pending = mesh.parse_status(row, '0000beef')
        self.assertEqual((node['pickup'], pending), ('ble', '1234567890abcdef'))
        self.assertTrue(node['hotspot'])
        self.assertEqual(node['wifiDbm'], -57)
        self.assertEqual(mesh.weight(-48), 3)
        self.assertNotIn("wifiDbm", mesh.parse_status(row.replace('h,-57','-'),'0000beef')[0])

    def test_windows_wlan_no_guessed_dbm(self):
        with patch('desktop.sessions.sys.platform','win32'), \
             patch('desktop.sessions.subprocess.CREATE_NO_WINDOW',0,create=True), \
             patch('desktop.sessions.subprocess.run') as run:
            run.return_value.stdout=b'Signal : 71%\r\n'
            self.assertEqual(wlan(),dict(value=71,unit='%'))
            run.return_value.stdout+=b'Rssi : -56\r\n'
            self.assertEqual(wlan(),dict(value=-56,unit='dBm'))
            run.return_value.stdout=b'Location access denied'
            self.assertEqual(wlan(),{})
