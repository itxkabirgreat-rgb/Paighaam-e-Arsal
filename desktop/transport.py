"""One message ID across both transports. Never treat a socket write as delivery."""
import asyncio
import ipaddress
import json
import re
import secrets
import time

PORT = 43617
SERVICE = "bdd00b10-639c-4cdc-b771-bab1193c3e21"
DATA = "bdd00b11-639c-4cdc-b771-bab1193c3e21"
RECEIPT = "bdd00b12-639c-4cdc-b771-bab1193c3e21"
NETWORKS = [ipaddress.ip_network(x) for x in ("192.168.0.0/16", "172.16.0.0/12", "10.0.0.0/8")]


class Unconfirmed(Exception):
    """No matching receipt. A lost receipt is different from a definite rejection."""


class Rejected(Exception):
    """The device answered, but it did not accept this session."""


def prepare(data):
    mode = data.get("mode")
    code = data.get("code")
    text = data.get("text")
    ip = data.get("ip", "")
    mid = data.get("id") or secrets.token_hex(8)
    if mode not in ("bluetooth", "wifi", "relay", "auto"):
        raise ValueError("Choose a transport.")
    if not isinstance(code, str) or not re.fullmatch("[0-9]{8}", code):
        raise ValueError("Use the eight-digit session code.")
    if not isinstance(text, str) or not text.strip() or len(text.encode("utf-8")) > 240:
        raise ValueError("Enter a message of 1–240 UTF-8 bytes.")
    if not isinstance(mid, str) or not re.fullmatch("[a-f0-9]{16}", mid):
        raise ValueError("Invalid message ID.")
    if mode in ("wifi", "auto"):
        try:
            addr = ipaddress.IPv4Address(str(ip))
            if not any(addr in net for net in NETWORKS) or not isinstance(ip, str):
                raise ValueError()
        except ValueError:
            raise ValueError("Enter Phone C’s private IPv4 address.") from None
    target = "relay" if mode == "bluetooth" else "final"
    packet = dict(id=mid, code=code, to=target, text=text.strip())
    return mode, ip, packet


def frame(packet):
    line = json.dumps(packet, ensure_ascii=False, separators=(",", ":")) + "\n"
    return line.encode("utf-8")


def verify(answer, packet):
    expected = "R" if packet["to"] == "relay" else "D"
    if answer == expected + packet["id"]:
        return
    if answer == "X" + packet["id"]:
        raise Rejected("Session rejected. Check the code on both phones and the optional key on C.")
    if answer == "N" + packet["id"]:
        raise Rejected("Enter C’s IP on Phone B and restart its relay.")
    if answer == "F" + packet["id"]:
        raise Unconfirmed("No destination receipt. Check B’s Wi-Fi and C’s receiver.")
    raise Unconfirmed("The response did not match this message.")


async def direct(ip, packet, port=PORT):
    writer = None
    try:
        async with asyncio.timeout(3.5):
            reader, writer = await asyncio.open_connection(ip, port, limit=64)
            writer.write(frame(packet))
            await writer.drain()
            reply = await reader.readuntil(b"\n")
            verify(reply[:-1].decode("ascii"), packet)
    except (OSError, EOFError, asyncio.LimitOverrunError, UnicodeError) as exc:
        raise Unconfirmed("No direct receipt from Phone C.") from exc
    finally:
        if writer is not None:
            writer.close()


async def write_ble(client, packet):
    data = frame(packet)
    # 20 bytes fit a basic ATT write even when no larger MTU was negotiated.
    for offset in range(0, len(data), 20):
        await client.write_gatt_char(DATA, data[offset:offset + 20], response=True)
    async with asyncio.timeout(9):
        while True:
            answer = bytes(await client.read_gatt_char(RECEIPT, use_cached=False)).decode("ascii")
            if answer in ("W", "W" + packet["id"]):
                await asyncio.sleep(0.2)
                continue
            verify(answer, packet)
            return


async def bluetooth(packet):
    try:
        from bleak import BleakClient, BleakScanner
    except ImportError as exc:
        raise Unconfirmed("Install requirements.txt in the Python environment running this window.") from exc
    try:
        async with asyncio.timeout(36):
            devices = await BleakScanner.discover(service_uuids=[SERVICE], timeout=4)
            if not devices:
                raise Unconfirmed("No Paighaam-e-Arsal relay found. Start Phone B and enable Bluetooth.")
            if len(devices) != 1:
                raise Unconfirmed("Several relays found. Leave only your own relay active.")
            async with BleakClient(devices[0], timeout=12) as client:
                await write_ble(client, packet)
    except (Unconfirmed, Rejected):
        raise
    except TimeoutError as exc:
        raise Unconfirmed("Bluetooth timed out. Check Phone B’s session log.") from exc
    except Exception as exc:
        raise Unconfirmed(f"Bluetooth unavailable ({type(exc).__name__}). Check the adapter and Phone B.") from exc


async def transmit(data, tcp=direct, ble=bluetooth):
    mode, ip, packet = prepare(data)
    started = time.monotonic()
    steps = []
    route = ""
    ok = False
    try:
        if mode in ("wifi", "auto"):
            steps.append("Trying Phone C on the LAN")
            try:
                await tcp(ip, packet)
                route = "A → C"
            except Unconfirmed:
                if mode != "auto":
                    raise
                steps.append("No direct receipt. Retrying the same ID through B")
        if not route:
            steps.append("Looking for one Paighaam-e-Arsal Bluetooth relay")
            await ble(packet)
            route = "A → B" if mode == "bluetooth" else "A → B → C"
        steps.append(("Phone B" if mode == "bluetooth" else "Phone C") + " confirmed receipt")
        ok = True
    except (Unconfirmed, Rejected) as exc:
        steps.append(str(exc))
    return dict(ok=ok, id=packet["id"], route=route, steps=steps,
                elapsed=round((time.monotonic() - started) * 1000))
