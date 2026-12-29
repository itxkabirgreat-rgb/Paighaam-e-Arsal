"""Pass the JVM test classpath as the first argument. See docs/TESTS.md."""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from desktop import transport


async def check(classpath):
    proc = await asyncio.create_subprocess_exec(
        "java", "-cp", classpath, "edu.paighaam.BridgeCheckKt",
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE)
    try:
        async with asyncio.timeout(15):
            port = int(await proc.stdout.readline())

            class RadioPipe:
                async def write_gatt_char(self, char, data, response):
                    assert response and char == transport.DATA and 0 < len(data) <= 20
                    proc.stdin.write(data)
                    await proc.stdin.drain()

                async def read_gatt_char(self, char, use_cached):
                    assert char == transport.RECEIPT and not use_cached
                    return (await proc.stdout.readline()).strip()

            pin = "12345678"
            msg = dict(mode="relay", code=pin, text="پہلا پیغام 🌙")
            first = transport.prepare(msg)[2]
            second = transport.prepare(dict(msg, text="Direct from Python"))[2]
            await transport.write_ble(RadioPipe(), first)
            await transport.direct("127.0.0.1", first, port)  # resend to test duplicate handling
            await transport.direct("127.0.0.1", second, port)
            try:
                await transport.write_ble(RadioPipe(),dict(first,code="00000000"))
            except transport.Rejected:
                pass
            else:
                raise AssertionError("Expected rejection")
            proc.stdin.close()
            print((await proc.stdout.readline()).decode().strip())
            assert await proc.wait() == 0
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()


if __name__ == "__main__":
    asyncio.run(check(sys.argv[1]))
