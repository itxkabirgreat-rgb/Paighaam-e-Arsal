# Paighaam-e-Arsal v2.0

A Python and Android classroom project about delivering a message across a changing network. Try a simulated network in the browser or send a real message from Windows through Android phones.

## Try the animated simulator

Extract the whole ZIP and double-click **Start-Simulator.html**. No internet or Python is needed to try the diagram. Open **Guided build** for a four-step exercise.

1. The seven-device mesh starts on A → B → E → G. The weights add up to 2 + 3 + 2 = **7**.
2. Add **Phone H** with a link to **A** of weight **1**. Choose **Connect**, select **H** and **G**, and enter **2**. The preview shows A → H → G at **3**.
3. Disconnect **H** and press **Send packet**. The animated packet follows the original path again. Open **Event log** to explain what changed.

Select any number on a link to edit it. In the simulator, each unit represents one simulated millisecond. The animation plays slowly so you can follow the hops. Select a device for its name, links and disconnect reason. Drag devices to rearrange the diagram. Use the route planner to change either endpoint. Choose the information icon for the calculation or **Analyze network** to compare algorithms.

Select **Mesh network → Build your own** to begin with two unconnected devices. Add up to 16 simulated devices in total. The theme button changes colors and motion. Use **All tools** to access the original Mesh routing, Hybrid relay, Message queue and other exercises.

## Present the same network in four views

The controls under the map work with your current simulated devices. Use the bookmark beside **Connect** to save up to eight named diagrams in the same browser on this device. Browser storage is specific to the site address and browser profile. Save your work before loading another example. Use **Undo** to recover the previous drawing.

| View | Try it on the default graph |
|---|---|
| **Build** | Select the A–B weight, change it from 2 to 9 and watch the path change. Use Undo. |
| **Compare** | Press **Race packets**. The mint path via B and E costs 7 ms. The gold path via D costs 11 ms. Each link takes time proportional to its weight during this race. |
| **Dijkstra** | Choose **Play steps**. Each step shows the current device, its best distance from the source and any newly improved estimates. The walkthrough stops when the destination is settled or all reachable devices have been visited. |
| **Outage drill** | Choose a relay or link on the active path and press **Run drill**. The four stages show the starting path, a failure, a detour or loss of connectivity, and recovery. The preview leaves your graph and delivery statistics unchanged. |

Use the **1×** button to cycle through 2×, 0.5× and 1×. Pause, use the slider, or step through the walkthrough and drill with the arrow buttons. On narrow screens use **Details** to see the controls below the diagram. Use **Build** or Escape to return to editing.

Use **Appearance** for the gradient, violet, blue and red palettes or **Reduce motion**. The animated packets are illustrative. The race shows simulated delay. The physical phone experiment has its own link scores.

**How the race finds the alternative.** A different simple route must skip at least one link from the active route. The simulator temporarily excludes each active-path link in turn, runs the chosen routing algorithm, then keeps the cheapest candidate. It can share some links with the first path. If two routes have the same total weight, both packets finish together.

## Test real phones

In **Device map**, the laptop is **A**, the relay is **B** and the receiver is **C**. Phones **D** and **E** are optional. The device map uses its own network and live scores. Drawing a link in the simulator does not pair hardware.

**For the two-Bluetooth-hop experiment, open Device map.** The hosted page and Start-Simulator.html run the simulation. Physical messaging requires the local Python launcher on Windows and the same Phase 2 app on both phones.

## Run on Windows 11

1. Extract the whole ZIP into a new folder. Keep the subfolders together. Install [Python 3.11 or later](https://www.python.org/downloads/windows/) if needed.
2. Keep internet on for first setup. Double-click **Start-Paighaam.bat**. It creates a virtual environment and installs Bleak. You can also open this folder in Antigravity or VS Code and run `.\Start-Paighaam.bat` in the PowerShell terminal.
3. Keep the terminal open. Use the **127.0.0.1** address printed there if the browser does not open. The launcher tries 8765 and chooses a free local port if Windows denies it or the port is taken.
4. Click **Device map → My phones**. If this opens a setup guide, check that you opened the address printed by Python. Stop Python with Ctrl+C after the demo.

## Install both phones

Use Android 8 or later. Both phones need Bluetooth Low Energy (BLE) advertising, scanning and GATT support. B must serve the laptop while connecting to C. Some phones cannot do both at once. B and C can be swapped to try another radio.

1. Download **Paighaam-Phase2.apk** on each phone or copy the APK from the extracted **install** folder by USB. Open it from Files → Downloads and choose **Install**. Only install a build you trust. If prompted, allow this file manager to install this APK, then switch that permission off again. Do not bypass a system security warning. You can also build from source below.
2. Open **Paighaam Mesh**. The older Studio app can remain installed. Turn on Bluetooth on all three devices. The app discovers peers directly. You can leave the Windows pairing screen closed.
3. **C** keeps Wi-Fi on. Select **C**, leave the optional text key blank and tap **Start mesh as C**. Allow Nearby devices. On Android 8–11 allow location while using the app and enable Location for scanning. Note C’s eight-digit room code.
4. **B** turns Wi-Fi off. Select **B**, replace the generated code with C’s eight digits, leave the key blank and tap **Start mesh as B**. Allow the same permissions. Wait until B shows C with a signal reading.
5. Keep both apps open and unlocked. Leaving the foreground or rotating a phone can stop its session. Start it again with the same code if necessary.

## Try these experiments

| Experiment | What to do | What to check |
|---|---|---|
| Two Bluetooth hops | After setup turn A’s Wi-Fi off. Enter the room code on A, press **Scan**, choose **Phone C** and **Via B**, then send a short message. | A → B → C. B’s log shows forwarding. C displays the text and the last six ID characters. They must match the laptop receipt. |
| Automatic selection | Enable **Automatic**. If C is in Bluetooth range, A may reach it directly even with Wi-Fi off. | **Compare paths** shows why a route wins. **Via B** forces a relay for a same-desk demonstration. |
| Direct LAN | Connect A to the same private network as C. Select **Automatic**, click **Scan** and send new text. Enter C’s Wi-Fi IPv4 address in the optional field if discovery is filtered. | A → C over Wi-Fi should win when C responds over that network. The Wi-Fi icon on C alone cannot provide A with a path. |
| Offline reason | Press **Pause this phone** on B and scan on A. Resume B, then rescan. | A pause can be reported while B still advertises. If B vanishes, the last known route and observation are shown. Silence alone cannot diagnose the exact cause. |
| SOS drill | Use sample text and confirm **SOS drill**. | A uses breadth-first search to list reachable phones, then sends a separate message to each with a common ID. Each destination returns its own receipt. No emergency service is contacted. |

During a video call keep A online and use **Via B**. C receives the second Bluetooth hop even while connected to Wi-Fi. Nothing is forwarded to the public internet. After setup, the Bluetooth experiment needs no internet or paid service.

## How it works

- **Discovery.** A scans BLE advertisements and sends a room-specific UDP query on port 43619. It requests each reachable phone’s battery, pause status and nearby peers. This can reveal C through B. Enable **Auto-refresh** to rescan 12 seconds after the previous operation finishes. A send can reuse a scan up to 12 seconds old.
- **Route selection.** Python uses a min-heap to expand loop-free paths in order of cost. Keeping alternatives is practical for this five-device graph. Wi-Fi costs 1 point. BLE costs 1–9 based on signal strength. Battery protection adds 4 for each relay below 30% or 9 below 15%. Equal scores favor fewer hops, then alphabetical paths, then LAN for identical paths. These figures are scores, not measurements of delay.
- **Forwarding.** The first hop can use BLE or TCP over the private LAN. Later hops use BLE in 20-byte chunks. Each Android relay passes on the original packet and waits for the receiver’s reply. The laptop can try up to three candidate paths with one ID. A destination keeps its last 512 IDs for the current session to suppress repeat deliveries.
- **Diagnostics.** The device map shows the last scan. A confirmed receipt means the destination app accepted the ID. A missing reply leaves delivery uncertain. Check C before resending. Live messages have no persistent offline queue. **Save log** exports up to 100 connection events. The Android session log displays received text. Simulation exports can include sample text.
- **Privacy.** Use non-sensitive examples on a trusted network. The eight-digit room code groups the demo devices and checks receipts. It is a weak shared secret. Ordinary messages are readable by relays. For optional AES-GCM text encryption, generate a 32-hex-digit key on A and enter it privately on each intended receiver before starting. A keyed receiver rejects plain messages. Identifiers, route, room tag and telemetry remain visible. Keep room codes and keys off recordings. SOS uses the same text key for all recipients.

## Troubleshooting

| Symptom | Next check |
|---|---|
| B cannot see C | Verify the same eight digits, different letters, BLE permissions and both foreground screens. Look for **Listening**. Wait for the next beacon. If Bluetooth was switched off, enable it and restart the session. |
| B sees C but Via B fails | Put all devices close together. Select **Phone B** with **Automatic** to test A → B first. Check B’s log for an error, switch phones if B cannot operate both BLE roles and rescan. |
| C has Wi-Fi but A chooses Bluetooth | Use the same private network. Guest or campus Wi-Fi can isolate clients. Try C’s IP directly. The app uses UDP and TCP 43619. |
| No confirmation | Check the receipt ID at C. Check room code and optional key settings. Scan again and retry the same text. An immediate retry after an unconfirmed send preserves the message ID. |
| The launcher is missing | In File Explorer extract the ZIP and open the folder containing **run.py** and **Start-Paighaam.bat**. Start it there. |

## Source and classroom demo

- **web/topology.js** creates and edits the simulator graph. **web/engine.js** calculates routes offline. **web/studio.js** handles the diagram, guided build and packet animation. **desktop/graph.py** implements the Python algorithms.
- **desktop/mesh.py** handles discovery, graph selection, status and delivery. **web/field.js** previews routes and operates the local API. Kotlin classes **MeshActivity**, **MeshRadio**, **MeshLan** and **MeshProtocol** implement the phone side.
- A source-only Git checkout excludes the signed APK and private signing key. To build your own, open **android** in Android Studio with JDK 17, Android SDK 35 and Build Tools 35.0.0. In PowerShell inside **android**, run `.\gradlew.bat :app:assembleDebug`. Install **app/build/outputs/apk/debug/app-debug.apk** on both phones. A different signing key may require uninstalling the test app first.
- [One-minute class script](docs/DEMO.md) · [Software tests and physical checklist](docs/TESTS.md) · [Studio simulator and original Bluetooth to Wi-Fi relay](docs/STUDIO.md). The original relay tools use a separate protocol on port 43617. Use that mode on both phones together with the **Original relay** desktop page.
