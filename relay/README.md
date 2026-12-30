# Room relay

The Windows launcher and Android client already use [the deployed service](https://paighaam-room-relay.raza-9275.chatgpt.site/health). No server setup is required to join a room. This separate public endpoint is for encrypted room traffic. The browser simulator runs independently.

## How it works

- Local delivery works independently. For a remote exchange, both endpoints opt in and need internet access to the same service. The room code identifies local peers. Online, the room identifier is derived from both the code and the shared key.
- Clients post to `/v1/sync` with their encrypted profile, a room identifier, an installation ID and at most 12 envelopes. Clients accept only profiles and packets that decrypt with their group key and expected addressing context. All group members share this key. This demo does not verify individual identities.
- The service holds a presence entry for 40 seconds and envelopes for 90 seconds after the last submission. Expired entries stop appearing and the next sync removes expired records. An acknowledgement removes its corresponding packet. A 200 response alone never clears the sender's draft.
- The relay sees opaque IDs, routing metadata, timing, message sizes and network addresses. It stores a short-lived hash of the address and minute for rate limiting. It accepts at most 420 requests per minute per address and at most 16 KiB per request. Use sample text and keep the shared credentials private.
- The worker uses a database binding named **DB** with the schema in **drizzle/0000_room.sql**. The local adapter uses the same worker with Node.js 24 and SQLite. The hosted endpoint depends on the account and hosting service remaining active.

## Run an independent test server

From the project root in PowerShell, use Node.js 24 or later.

```powershell
node relay/server.mjs
```

This listens on 127.0.0.1 port 8787 using a temporary in-memory database. To test Windows against it, open a second PowerShell terminal in the project directory and run the following.

```powershell
$env:PAIGHAAM_RELAY = "http://127.0.0.1:8787/v1/sync"
.\Start-Paighaam.bat
```

Loopback works only on this computer. For independent long-term hosting put the adapter behind HTTPS, set **RELAY_DB** to a writable SQLite file outside the project, configure trusted proxy rate limits, and supervise the process. The adapter uses the direct peer address for its quota, so a reverse proxy can share one quota across clients. Set **PAIGHAAM_RELAY** on Windows and change **RELAY** in Android's **Online.kt** to the same HTTPS sync URL before building the replacement APK. Preserve the shared room credentials to reopen existing drafts. The public service is a classroom convenience with no uptime guarantee.
