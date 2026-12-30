"""Encrypted browser ↔ Kotlin integration. Defaults to a local test relay.
Pass a Java classpath containing OnlineCheckKt, org.json and kotlin-stdlib.
To exercise a hosted relay explicitly, set PAIGHAAM_RELAY to its HTTPS sync URL.
"""
import asyncio
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import threading
import urllib.request

from playwright.sync_api import sync_playwright
root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
import run
from desktop import mesh

async def no_radio(*args):
    return []

def check():
    pin = str(secrets.randbelow(10**8)).zfill(8)
    key = secrets.token_hex(16)
    endpoint = os.getenv("PAIGHAAM_RELAY", "http://127.0.0.1:8787/v1/sync")
    os.environ["PAIGHAAM_RELAY"] = endpoint
    run.MESH = mesh.Mesh(no_radio, no_radio)
    server = run.ThreadingHTTPServer(("127.0.0.1", 0), run.Handler)
    run.HOST = "%s:%d" % server.server_address
    run.ORIGIN = "http://" + run.HOST
    server.loop = asyncio.new_event_loop()
    threading.Thread(target=server.loop.run_forever, daemon=True).start()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    phone = subprocess.Popen(["java", "-cp", sys.argv[1], "edu.paighaam.OnlineCheckKt"],
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    def feed(line):
        phone.stdin.write(line + "\n")
        phone.stdin.flush()

    def cycle(expected, command="sync", lose=False):
        feed(command)
        raw = phone.stdout.readline()
        assert key not in raw and "Test Pixel" not in raw and "Received" not in raw
        wire = json.loads(raw)
        if lose:
            assert wire["send"][0]["kind"] == "ack"
            wire["send"] = []
        request = urllib.request.Request(endpoint, json.dumps(wire).encode(),
                                         {"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=15) as reply:
            feed(json.dumps(json.load(reply)))
        assert phone.stdout.readline().strip() == "OK " + expected

    try:
        feed(pin)
        feed(key)
        cycle("0 false")
        with sync_playwright() as pl:
            browser = pl.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            def step(button="#scan"):
                page.click(button)
                page.wait_for_function("!document.querySelector('#scan').disabled")
                assert not errors, errors
            def join(secret):
                page.goto(run.ORIGIN + "/field.html")
                page.uncheck("#autoScan")
                page.fill("#pin", pin)
                page.check("#online")
                page.fill("#key", secret)
                step()
            join(secrets.token_hex(16))
            assert "Test Pixel" not in page.text_content("#dest")
            join(key)
            assert "Test Pixel" in page.text_content("#dest"), (page.inner_html("#dest"),page.inner_text("#netState"),page.inner_text("#dispatchStatus"))
            assert "Internet" in page.inner_text("#rationale")
            assert "Internet relay" in page.inner_text("#readings")
            attempted = []
            page.on("request",lambda r: attempted.append(r.url) if r.url.endswith("/api/relay") else None)
            page.check("#testLocal")
            assert page.is_disabled("#online") and not page.is_checked("#online")
            step()
            page.fill("#letter","Offline mode test")
            step("#sendNow")
            assert page.is_visible("#drafts") and not attempted,attempted
            page.click("[data-cancel]")
            page.uncheck("#testLocal")
            page.check("#online")
            step()
            assert attempted
            page.route("**/api/relay", lambda r: r.fulfill(status=503, json={"error": "Offline"}))
            step()
            assert "Save draft" in page.inner_text("#sendNow")
            page.fill("#letter", "offline پیغام")
            step("#sendNow")
            assert "offline پیغام" in page.inner_text("#drafts")
            saved = page.evaluate("JSON.stringify(localStorage)")
            assert "offline پیغام" not in saved and key not in saved
            join(key)
            assert "offline پیغام" in page.inner_text("#drafts")
            page.unroute("**/api/relay")
            step()
            cycle("1 false")
            cycle("1 false", lose=True)
            assert page.is_visible("#drafts")
            step()
            cycle("1 false")
            step()
            assert not page.is_visible("#drafts")
            assert "Confirmed" in page.inner_text("#receipts")
            cycle("1 false", command="reply")
            step()
            assert "Received پیغام" in page.inner_text("#chat")
            cycle("1 true")
            step()
            assert page.locator("#chat .incoming").count() == 1
            join(key)
            assert page.inner_text("#chat").count("Received پیغام") == 1
            assert "Receipt " in page.inner_text("#chat") and "Internet relay" in page.inner_text("#chat")
            page.click("#clearChat")
            join(key)
            assert "Received پیغام" not in page.inner_text("#chat")
            assert not errors, errors
            browser.close()
            print("PASS · browser ↔ Kotlin, key isolation, offline send, reload, lost receipt, retry and reply")
    finally:
        phone.stdin.close()
        phone.wait(timeout=10)
        server.shutdown()
        server.server_close()
        server.loop.call_soon_threadsafe(server.loop.stop)

if __name__ == "__main__":
    check()
