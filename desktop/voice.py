"""Exchange call setup data with phones already verified in the local room."""
import asyncio
import json
import time
from .mesh import PEER, PORT, private


async def exchange(ip, peer, data):
    if not private(ip):
        return None
    message = {**data, "send": [p for p in data["send"] if p["target"] == peer]}
    raw = b"V9|" + json.dumps(message, separators=(",", ":")).encode()
    if len(raw) > 16384:
        return None
    async with asyncio.timeout(1.8):
        reader, writer = await asyncio.open_connection(ip, PORT, limit=16384)
        try:
            writer.write(raw + b"\n")
            await writer.drain()
            reply = await reader.readuntil(b"\n")
        finally:
            writer.close()
        if not reply.startswith(b"V9|"):
            return None
        row = json.loads(reply[3:])
        if (row.get("room") != data["room"] or row.get("me") != peer
                or not isinstance(row.get("profile"), str) or len(row["profile"]) > 512
                or not isinstance(row.get("send"), list) or len(row["send"]) > 12):
            return None
        parts = [dict(sender=peer, id=p.get("id"), box=p.get("box"), kind="msg")
                 for p in row["send"] if isinstance(p, dict) and p.get("target") == data["me"]]
        return dict(device=peer, box=row["profile"]), parts


async def sync(mesh, payload):
    data = payload["data"]
    if (not mesh.desk or data["me"] != mesh.desk or payload["pin"] != mesh.fingerprint
            or len(data["send"]) > 12 or not all(isinstance(p, dict) and
                isinstance(p.get("target"), str) and PEER.fullmatch(p["target"]) for p in data["send"])):
        raise ValueError("Scan this room first.")
    peers = [(peer, ip) for peer, (ip, stamp) in mesh.recent_lan.items()
             if time.monotonic() - stamp < 50]
    results = await asyncio.gather(*(exchange(ip, peer, data) for peer, ip in peers),
                                   return_exceptions=True)
    people, incoming = [], []
    for item in results:
        if isinstance(item, tuple):
            people.append(item[0])
            incoming.extend(item[1])
    return dict(peers=people, incoming=incoming[:64])
