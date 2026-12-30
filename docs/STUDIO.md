# Original Studio and Bluetooth to Wi-Fi relay

For the newer Bluetooth to Bluetooth route, use the Device map and the main README. The steps below cover the original simulator and the optional Original relay page.

## Show it in class

1. Extract the entire ZIP into a new folder. Keep all folders together. Open **Start-Simulator.html** in Edge or Chrome and choose **All tools → Mesh routing**. You can also open **web/mesh.html** directly. No installation is needed for the diagrams.
2. Press **Send packet** and **Disconnect B**. A retries through C. Disconnect C too, queue a packet, and reconnect either relay. **See calculation** shows how each delay was obtained.
3. Try **Hybrid relay**. Turn on Direct Wi-Fi to bypass B. Change the individual Bluetooth and Wi-Fi links. **Analyze route** copies the exact diagram to the experiments workspace. **Undo** retrieves the previous graph.
4. **Guided demo** is a separate six-step animated introduction. Pause the story to explain a step. **Field guide** includes a one-minute speaking script and an optional 25-second film. Use the expand icon for presentation mode on desktop.
5. Use one browser tab. Use the colored circle at the top to change themes and reduce motion. The four-square menu opens all tools on small screens. When browsers isolate local files, use the Python launcher below for reliable cross-page storage.

For a video call, keep the laptop online. **Through relay** sends by Bluetooth first even when the laptop has a Wi-Fi connection. Use this to demonstrate the physical relay without dropping the call. Only disable the laptop’s Wi-Fi when another connection, such as Ethernet, carries the call or after you have left the call.

## Run the live application in Antigravity or VS Code

You need Windows 11, Python 3.11 or newer (3.12 recommended), a laptop with BLE, and two Android 8+ phones. B needs Bluetooth Low Energy advertising support. You need an ordinary private Wi-Fi network where devices can reach each other. No cloud service is required.

1. Install Python from [python.org](https://www.python.org/downloads/windows/) if needed. Enable the Python launcher during setup.
2. Open the extracted **Paighaam-e-Arsal-v6.0** folder in your editor. In the PowerShell terminal run the command below, or double-click the same file in Explorer.

```powershell
.\Start-Paighaam.bat
```

The first run creates a virtual environment and installs Bleak from PyPI, so do this while online. Python opens a local web page. It tries port 8765 first and requests a free port if Windows rejects that port or another program uses it. Use the address printed in the terminal. Keep the terminal open. Stop with Ctrl+C. The demo page works offline even if Python setup fails.

For manual setup, run the following from the folder containing run.py.

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe run.py
```

Use your installed Python version in the first command. Use the page opened by the Python app for live messaging. A generic Live Server preview only shows the simulation.

## Prepare the phones

1. Copy **install/Paighaam-e-Arsal-v6.0.apk** to both phones. Open the APK with the Android package installer. On each device choose **Open original relay tools** before following these steps. You can alternatively build from source using the steps below.
2. Put both phones on the same private Wi-Fi. Keep both apps in the foreground. Leaving the app, rotating the phone or closing a session may stop it.
3. On **C**, choose **Receiver**, leave the optional key empty and tap **Start receiver**. Scroll to the log. Note its IPv4 address and the eight-digit code. Keep the code out of screen recordings.
4. On **B**, choose **Wi-Fi test**. Enter C’s IP and code. Send a short message. Check that C shows the text and B shows confirmation. This checks module 2 independently.
5. On **B**, choose **Relay**, confirm the same address and code, turn on Bluetooth, and tap **Start relay**. Allow Nearby devices when asked. Wait for **Bluetooth ready**.
6. On **A**, turn on Bluetooth. Open **Original relay** in the Python app. Enter C’s code, select a mode and send a short message. Use just one advertising relay at a time. No manual Windows pairing is required by this prototype.

| Laptop mode | What to expect |
|---|---|
| Bluetooth only | A sends to B. B confirms locally. C receives nothing. For this test alone the IP on B can be blank. |
| Direct LAN | A sends to C’s private IP. Both must have a working IP path. |
| Through relay | A sends to B over BLE. B forwards to C over local Wi-Fi. A waits for C’s receipt. |
| Automatic | A tries C directly on each send. With no valid delivery receipt it can retry through B with the same ID. An explicit session rejection stops the attempt. |

For an automatic failover demonstration, first put A on the same Wi-Fi as C. Try Automatic and check for A → C. Turn off laptop Wi-Fi only if you can safely lose its network connection and there is no other LAN path to C. Keep Bluetooth on. Send a new message and expect A → B → C. Reconnect A, then send again. The direct route should return.

## Optional message encryption

Use the Phase 2 APK in this ZIP on both Android devices. Begin with encryption off. Use only non-sensitive classroom messages. When you are ready to test encrypted text, follow these steps.

1. On A choose Automatic, Through relay or Direct LAN. Select **Encrypt text** and **Generate key**. Privately reveal the 32 hex digits on A, away from screen sharing.
2. Stop the receiver on C, enter the same key there and restart the receiver. Verify the IP and eight-digit session code again. B only needs C’s code and IP.
3. Send from A. The browser encrypts the text using Web Crypto AES-128-GCM with a random 12-byte nonce and binds the message ID as additional authenticated data. C uses the platform cipher to verify and decrypt the text. A keyed receiver rejects plaintext. Leave C’s key blank to run B’s plain Wi-Fi test again.

The encrypted text limit is 146 UTF-8 bytes. Plain text permits 240 bytes. The prefix `pae1.` is reserved. The application does not persist the encryption key. Keep it available privately for each new browser session. The short session code, route, message ID and receipt are outside this encryption. The app is a classroom prototype with no identity infrastructure. Use a trusted local network.

## Ten pages

| Page | Use it to demonstrate |
|---|---|
| Mesh routing | Show A–B–D at 5 ms, A–C–D at 8 ms and a complete outage. |
| Hybrid relay | Show two different radios on one route or a single direct link. |
| Guided demo | Play, pause and step through six scenes. This practice graph is independent of the saved diagrams. |
| Network builder | Drag devices, edit delay and cost separately, add or remove nodes and links, and choose endpoints. |
| Algorithm arena | Replay Dijkstra, Bellman–Ford, Prim and Kruskal. Compare distances and network costs separately. |
| Failure lab | Find critical devices, bridges and groups with DFS. Switch off D on the default graph. |
| Message queue | Compose messages, test SOS priority, deliver reachable messages and reject duplicate IDs. |
| Original relay | Send from Windows to the Android app. A matching ID confirms app receipt. |
| Activity & replay | Inspect simulation counters and snapshots, play history and export JSON or CSV. |
| Field guide | Practice the talk and review the algorithms and film. |

## Technical notes

- Python serves the local app, runs the editable network analysis in **desktop/graph.py**, and handles TCP and BLE in **desktop/transport.py**. The editable graph uses a hash map of adjacency lists with linked entries, distance arrays, heaps and union-find. **desktop/pages.py** regenerates the HTML shells. **desktop/routing.py** provides the two examples for the video and reference tests.
- The browser engine in **web/engine.js** recalculates routes immediately even when offline. The Python launcher additionally runs the analysis endpoint for the builder, arena and failure lab. Canvas draws the landscapes. SVG, CSS and the Web Animations API draw devices, links and traveling packets. No external resources are loaded for the simulator.
- The mesh and hybrid diagrams use illustrative weights. Animation time is slowed for teaching. The traveling plane previews the active route. Only sending or queuing creates a counted message. The active diagram retries from A on a path change and resumes waiting packets on reconnection. A diagram reset restores links while preserving the queue. The simulator pauses when the tab is hidden.
- The browser queue holds up to 100 messages. SOS comes first among waiting messages. Equal priority preserves arrival order among reachable messages. Builder messages use the endpoints selected when queued. If a device is removed, undo or reconnect it before dispatch. The undo stack holds 24 graph snapshots per workspace. Up to 110 recent events and 512 receipts are retained, subject to browser storage limits. Use sample data because simulated text is saved locally and included in exports.
- Original relay uses one Android relay and a direct-first policy. Use Device map for multi-hop discovery. There is no background outbox for real messages. After an unconfirmed send, immediately retrying the same message, session and target with unchanged key reuses the ID. Android keeps 512 IDs per session. A receipt confirms app acceptance only. Delivery still requires a working path from B to C.

## If something fails

| Symptom | What to check |
|---|---|
| Simulator only | Launch Start-Paighaam.bat and use its 127.0.0.1 page. Refresh after restarting Python. |
| No relay found | Start B, allow Nearby devices, keep B open and close to A. Check that Windows Bluetooth is enabled. Swap B and C if B cannot advertise. |
| Cannot get a Wi-Fi IP | Use a normal network with a private IPv4 address. Restart Receiver after joining Wi-Fi. |
| Wi-Fi test fails | Verify code and IP. Avoid guest Wi-Fi with client isolation. Both phones must be allowed to reach TCP port 43617 on their network. |
| More than one relay | Stop other instances of this project’s relay. |
| Code rejected | Use the same eight digits on all three devices. Restart the relay after changing its settings. |
| Phone shows the message but A says unconfirmed | A receipt may have been lost. Retry once with identical details while C stays open. |
| Call is tomorrow and BLE fails | Use the two diagrams or web/intro.mp4 and clearly identify them as simulation. |

Use non-sensitive test messages on a trusted private network. The eight-digit code only filters sessions. Use the optional shared key on A and C to encrypt message text. No remote server or public internet routing is included. A distant destination still needs a network path from B.

## Rebuild or inspect the project

- Open **android** in Android Studio with JDK 17 or a compatible Gradle JDK. Install Android SDK Platform 35 and Build Tools 35.0.0. Let Gradle sync. From that directory run `.\gradlew.bat :app:assembleDebug`. The output is **app/build/outputs/apk/debug/app-debug.apk**. A new signing key may require uninstalling the packaged demo first.
- Optional video regeneration uses Python 3.12 and FFmpeg with the libx264 encoder on PATH. Install `python -m pip install -r motion/requirements.txt` in a separate virtual environment, then run `python motion/render.py` from the project root. This is unnecessary for ordinary use.
- See **docs/DEMO.md** for the speaking script and **docs/TESTS.md** for the checks and limits.
- The included Gradle wrapper carries its license in android/gradle. The Manrope and Space Grotesk fonts include their OFL licenses in web/fonts. The original landscapes are drawn locally. No external assets are fetched by the interface.
- The repository ignores generated APKs, local credentials, signing keys, build output and virtual environments. The installable APK is included in this ZIP for convenience.
