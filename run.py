"""Local desktop bridge. Only the browser on this laptop may issue a send request."""
import asyncio
import urllib.request
import os
import errno
import json
import re
import secrets
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from desktop.transport import transmit
from desktop.mesh import Mesh
from desktop.voice import sync as voice_sync
from desktop.graph import analyze

ADDRESS = ("127.0.0.1", 8765)
HOST = "%s:%d" % ADDRESS
ORIGIN = "http://" + HOST
ORIGINAL_ORIGIN = ORIGIN
WEB = Path(__file__).resolve().parent / "web"
TYPES = {".jpg": "image/jpeg", ".mp4": "video/mp4", ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2"}
TYPES[".svg"] = "image/svg+xml"
FILES = {"/": "index.html"}
for asset in WEB.rglob("*"):
    if asset.is_file() and asset.suffix in TYPES and asset.resolve().is_relative_to(WEB):
        name = asset.relative_to(WEB).as_posix()
        FILES["/" + name] = name
TOKEN = secrets.token_urlsafe(24)
LOCK = threading.Lock()
MESH = Mesh()


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def reply(self, status, value, content_type="application/json"):
        if not isinstance(value, bytes):
            value = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(value)))
        self.end_headers()
        self.wfile.write(value)

    def video(self, file):
        """Honor byte-range requests so the player can seek without reloading the film."""
        size = file.stat().st_size
        start, end = 0, size - 1
        requested = self.headers.get("Range")
        if requested:
            match = re.fullmatch(r"bytes=([0-9]{1,12})-([0-9]{0,12})", requested)
            if match:
                start = int(match[1])
                end = min(end, int(match[2] or end))
            if not match or start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.end_headers()
                return
        self.send_response(206 if requested else 200)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "private, max-age=600")
        if requested:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        remain = end - start + 1
        self.send_header("Content-Length", str(remain))
        self.end_headers()
        with file.open("rb") as stream:
            stream.seek(start)
            while remain:
                data = stream.read(min(remain, 65536))
                if not data:
                    break
                try:
                    self.wfile.write(data)
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                    break  # The browser switched scenes.
                remain -= len(data)

    def do_GET(self):
        if self.headers.get("Host") != HOST:
            return self.reply(403, {})
        if self.path == "/api/session":
            return self.reply(200, {"token": TOKEN})
        self.path = self.path.split("?", 1)[0]
        if self.path not in FILES:
            return self.reply(404, {})
        file = WEB / FILES[self.path]
        if file.suffix == ".mp4":
            return self.video(file)
        content = file.read_bytes()
        if self.path == "/app.js":
            # The browser checks the exact loopback origin before enabling Live devices.
            # Adapt the served copy only, leaving the downloaded web files untouched.
            content = content.replace(ORIGINAL_ORIGIN.encode("ascii"), ORIGIN.encode("ascii"))
        self.reply(200, content, TYPES[file.suffix])

    def do_POST(self):
        if (self.path not in ("/api/send", "/api/graph", "/api/mesh", "/api/voice", "/api/relay") or self.headers.get("Host") != HOST
                or self.headers.get("Origin") != ORIGIN or self.headers.get("X-Session") != TOKEN
                or self.headers.get_content_type() != "application/json"):
            return self.reply(403, {"error": "Reopen the local Paighaam-e-Arsal page."})
        if self.path == "/api/voice":
            try:
                size = int(self.headers.get("Content-Length", 0))
                if not 1 <= size <= 17000:
                    raise ValueError()
                payload = json.loads(self.rfile.read(size))
                job = asyncio.run_coroutine_threadsafe(voice_sync(MESH, payload), self.server.loop)
                return self.reply(200, job.result(timeout=4))
            except (TimeoutError, ValueError, TypeError, KeyError, AttributeError):
                return self.reply(400, {"error": "Scan this room before opening local calls."})
        if self.path=="/api/relay":
            # The browser sends sealed envelopes only. The host is fixed by the launcher.
            try:
                n=int(self.headers.get("Content-Length",0))
                if not 1<=n<=16384:return self.reply(400,{"error":"Invalid sync request"})
                data=self.rfile.read(n)
                endpoint=os.environ.get("PAIGHAAM_RELAY","https://paighaam-room-relay.raza-9275.chatgpt.site/v1/sync")
                if not endpoint.startswith(("https://","http://127.0.0.1:")):raise ValueError()
                if set(json.loads(data))!={"profile","me","send","room"}:raise ValueError()
                request=urllib.request.Request(endpoint,data,{"Content-Type":"application/json"})
                with urllib.request.urlopen(request,timeout=10) as response:
                    result=json.loads(response.read(150000))
                    if not isinstance(result,dict):raise ValueError()
                return self.reply(200,result)
            except (OSError,ValueError,TypeError):
                return self.reply(503,{"error":"Internet relay unavailable. Saved drafts will retry."})
        if self.path == "/api/graph":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 131072:
                    raise ValueError("Invalid length.")
                data = json.loads(self.rfile.read(length))
                return self.reply(200, analyze(data))
            except (TypeError, KeyError, ValueError, AttributeError, RecursionError):
                return self.reply(400, {"error": "Invalid network or link weights."})
        if not LOCK.acquire(blocking=False):
            return self.reply(409, {"error": "A send is already in progress."})
        future = None
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 4096:
                raise ValueError("Check message length.")
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError("Invalid message.")
            is_mesh = self.path == "/api/mesh"
            job = MESH.handle(payload) if is_mesh else transmit(payload)
            future = asyncio.run_coroutine_threadsafe(job, self.server.loop)
            self.reply(200, future.result(timeout=150 if is_mesh else 48))
        except ValueError as exc:
            self.reply(400, {"error": str(exc)})
        except TimeoutError:
            if future is not None:
                future.cancel()
            self.reply(504, {"error": "Timed out. Check the receiver before retrying."})
        except Exception:
            self.reply(500, {"error": "Unconfirmed. Check the phones and the Python terminal."})
        finally:
            LOCK.release()


def bind_server():
    """Prefer the usual address. Let the OS allocate a free local port if necessary."""
    try:
        return ThreadingHTTPServer(ADDRESS, Handler)
    except OSError as error:
        denied_or_busy = (
            isinstance(error, PermissionError)
            or error.errno in (errno.EACCES, errno.EADDRINUSE, 10013, 10048)
            or getattr(error, "winerror", None) in (10013, 10048)
        )
        if not denied_or_busy:
            raise
        print(f"Port {ADDRESS[1]} is unavailable. Selecting a free local port...", flush=True)
        # Port zero lets Windows choose and bind a port in a single operation.
        return ThreadingHTTPServer((ADDRESS[0], 0), Handler)


def main():
    global HOST, ORIGIN
    try:
        server = bind_server()
    except OSError as error:
        print(f"Cannot start the local web server: {error}", flush=True)
        print("For the offline simulator, open web/index.html in your browser.")
        raise SystemExit(1) from None
    # Use the actual port for browser launch, the frontend, and Host/Origin validation.
    HOST = "%s:%d" % server.server_address
    ORIGIN = "http://" + HOST
    loop = asyncio.new_event_loop()
    server.loop = loop
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    print(f"Paighaam-e-Arsal is running at {ORIGIN}   |   Press Ctrl+C to stop.", flush=True)
    try:
        webbrowser.open(ORIGIN)
        # Keep one event loop for all WinRT Bluetooth operations.
        loop.run_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.shutdown()
        server.server_close()
        pending = asyncio.all_tasks(loop)
        for task in pending:
            task.cancel()
        if pending:
            loop.run_until_complete(asyncio.gather(*pending, return_exceptions=True))
        loop.run_until_complete(MESH.sessions.clean(all_links=True))
        loop.run_until_complete(loop.shutdown_asyncgens())
        loop.close()


if __name__ == "__main__":
    main()
