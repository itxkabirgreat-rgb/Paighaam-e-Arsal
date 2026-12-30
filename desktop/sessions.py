"""One serialized BLE exchange per laptop. Keep working links between scans."""
import asyncio
import time
import re
import subprocess
import sys
from contextlib import suppress


class Sessions:
    def __init__(self):
        self.live = {}
        self.active = set()
        self.timer = None

    async def drop(self, identity):
        entry = self.live.pop(identity, None)
        if entry:
            with suppress(Exception):
                await asyncio.wait_for(entry[1].disconnect(), 3)

    async def clean(self, all_links=False):
        if self.timer:
            self.timer.cancel()
            self.timer = None
        for key, (device, client, stamp) in list(self.live.items()):
            if key in self.active and not all_links:
                continue
            if all_links or not client.is_connected or time.monotonic() - stamp > 70:
                await self.drop(key)
        if self.live:
            self.arm()

    def arm(self):
        if not self.timer:
            self.timer = asyncio.get_running_loop().call_later(20, self.sweep)

    def sweep(self):
        self.timer = None
        asyncio.create_task(self.clean())

    def connected(self):
        return {key: dev for key, (dev, client, _) in self.live.items() if client.is_connected}

    async def exchange(self, key, peer, operation):
        from bleak import BleakClient
        if key in self.active:
            raise ConnectionError("Bluetooth exchange still in progress")
        self.active.add(key)
        try:
            row = self.live.get(key)
            if row and (not row[1].is_connected or row[0].address != peer.address):
                await self.drop(key)
                row = None
            if not row:
                if len(self.live) >= 4:
                    await self.drop(min(self.live, key=lambda k: self.live[k][2]))
                client = BleakClient(peer, timeout=8)
                self.live[key] = (peer, client, time.monotonic())
                await asyncio.wait_for(client.connect(), 10)
            else:
                client = row[1]
            result = await operation(client)
            self.live[key] = (peer, client, time.monotonic())
            self.arm()
            return result
        except BaseException:
            await self.drop(key)
            raise
        finally:
            self.active.discard(key)


def wlan():
    """Read only the connected interface signal, never retain network names."""
    if sys.platform != 'win32':
        return {}
    try:
        data = subprocess.run(['netsh', 'wlan', 'show', 'interfaces'], timeout=3,
                              capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)
        raw = data.stdout.decode('ascii', errors='ignore')
        percent = re.search(r'(?mi)^\s*Signal\s*:\s*(\d{1,3})\s*%', raw)
        dbm = re.search(r'(?mi)^\s*Rssi\s*:\s*(-\d{1,3})', raw)
        if dbm and -126 <= int(dbm[1]) < 0:
            return dict(value=int(dbm[1]), unit='dBm')
        if percent and int(percent[1]) <= 100:
            return dict(value=int(percent[1]), unit='%')
    except (OSError, subprocess.SubprocessError):
        pass
    return {}
