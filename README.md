# Paighaam-e-Arsal

A Python and Android classroom project about delivering messages across a changing network. For physical devices start with **[START-HERE.txt](START-HERE.txt)**. The website simulator is a separate practice tool.

## Voice calls in v9.0

Call another Android phone from Android or Windows. A phone can also call Windows. Both sides can talk at once. For phone-to-phone calls the laptop can stay off.

1. Install the matching APK on every phone. Keep Android System WebView up to date. Use **Automatic** on phones. Choose one row below for both devices.
2. Enter the same eight room digits and give the devices different names. On Android tap **Join room → Chat → Voice calls**. On Windows launch **Start-Paighaam.bat**, open **Device map → My phones** in Chrome or Edge, enter the room details, keep **Auto-refresh** checked, press **Scan** and click **Voice calls**.
3. Keep the call screen open on both ends. The list requires two fresh updates. Select a name and press **Call**. On the other device press **Answer** or **Decline**. Allow microphone access when calling or answering. Try **Mute**, Android **Speaker** and **End**. Recent calls disappear when you close the screen.

| Situation | Choose on both ends | What carries the audio |
| --- | --- | --- |
| Two different Wi-Fi networks, or Wi-Fi and mobile data | Turn off Offline test and enable **Internet relay**. Generate one room key and privately share the same 32 hex characters. | WebRTC tries a direct path. You can configure a TURN server for restrictive networks. |
| Same Wi-Fi without internet | Enable **Offline test**. Use matching keys or leave both keys blank. | Direct local WebRTC. Both clients need a reachable local address. |
| Two clients of one hotspot | Same as local Wi-Fi. A hotspot can block client-to-client traffic. Android hotspot hosts may lack a usable Wi-Fi client address. | Direct local WebRTC if the network permits it. |
| Bluetooth only or several message relays | Use text messages. | Voice requires a live IP connection. |

**If the list stays empty**, check that both call screens are open, both modes match, and both devices have the same key. Local laptop calls need a recent Wi-Fi scan. Guest Wi-Fi can isolate devices. For online calls confirm internet access on each device. Allow several seconds for updates.

**If it rings but cannot connect**, the devices reached each other for setup but could not establish a live audio path. Try switching one phone to another network. With a trusted TURN service, open **Advanced → TURN server** on both devices before calling. Enter the provider's TURN URL, username and password. An example URL format is `turns:your-server.example:5349`. These fields last for this screen only. There are no bundled TURN credentials. The provider may charge for traffic. Leave the fields empty for direct calls.

**If it connects but you cannot hear speech**, check microphone permissions on Android and in your browser, volume, mute and the selected speaker. Use headphones to avoid feedback. The bars show your microphone level. The line below shows the selected path and available round-trip time and received packet loss. An interrupted connection gets a short recovery window. Redial after failure.

**Scope and privacy.** Use trusted rooms for demonstrations. The Windows launcher and the APK share the call screen in **web/voice**. The app exchanges encrypted invitations and WebRTC setup descriptions separately from chat. The online room service handles signaling. It does not stream or store the audio. Internet mode uses Google's STUN service for address discovery and the optional TURN provider for media relay. Peers can learn network addresses. A shared secret authenticates room membership, so another member can impersonate a device. Use a random private key for sensitive room details. Local mode configures no external ICE servers and uses the existing Wi-Fi listener. Active WebRTC audio is separate from the message routing graph. The app has no call recording, phone number dialing or background ringing. Leaving the Android call screen ends audio. Only one call at a time is supported.

## What changed in v8.0

- **One entry for each laptop.** Both the local path and the internet relay use the same browser installation ID. Local probes identify their source and carry the full hop sequence. A phone offers its reply to that laptop ID only. Keep the same browser profile and local address including port. A new profile or cleared site data can create a new ID. If you have an older unassigned laptop draft, use **Choose a laptop for this older draft** after the updated laptop scans.
- **Bluetooth sessions.** Android and Windows reuse successful outgoing BLE connections, up to four at once when supported. Idle sessions are released. Closing the room stops phone sessions. A failed exchange discards that client and discovery or the next permitted send can open it again. Keep the room active and the local desktop tab visible. A BLE advertisement alone cannot confirm delivery.
- **Android Map.** Tap a device to address it. The link list shows which neighbors reported a connection. Green indicates Wi-Fi, blue indicates Bluetooth and dashed violet represents the internet relay. Offline contacts remain available for drafts. A computer appears once it scans locally or is discovered online.
- **Signals.** Choose a connection and a 1-, 5- or 15-minute window. Touch the chart to inspect a time. Red indicates a failed check or an unavailable link. Blank intervals indicate missing data. Android samples about every 2.5 seconds, with connected BLE readings rotated across peers. Windows updates on Scan and Auto-refresh. Neighbor reports and modem readings can arrive less often. The charts keep up to 15 minutes in memory during an active session.
- **What each measurement means.** A Wi-Fi dBm value measures the link from a device to its access point. The hotspot checkbox labels an existing client connection and cannot enable tethering. The host itself has no RSSI to itself. Android peers can report their own Wi-Fi reading on a local probe. Windows can return a percentage instead of dBm, or no reading if the system does not expose one. Mobile signal uses the strongest available modem reading on supported Android devices. Internet is measured by relay round-trip time in milliseconds. There is no artificial heartbeat.
- **Connection failures.** Look beside a red cross and open its details. Android **Devices** and **Log** show the last issue, such as a GATT error, a timeout or a missing permission. An absent signal cannot tell you why the phone went away. Bluetooth weight uses the integer part of (−RSSI − 30) / 6, limited to 1 through 9. For example, −48 dBm costs 3. A held link without fresh signal strength receives a conservative cost of 9.
- **Message receipts.** A confirmed outgoing message includes its text, actual route, transports, submission and confirmation times, elapsed time and receipt ID. The elapsed time includes waiting for a route. Recent confirmed messages are kept on the sending device. An unconfirmed draft remains in the queue.
- **Offline test.** Choose this on every participating device before joining or scanning. It prevents use of the internet relay for that room session. Local Wi-Fi and Bluetooth can still work. For a Bluetooth-only demonstration choose Bluetooth on each phone and Bluetooth only in Dispatch. Exit the room to change Android test mode. Existing internet-only drafts wait until you re-enable online access.

## Room delivery

- **Different networks.** Enable **Internet relay** on Windows and Android to send over Wi-Fi or mobile data. Each online endpoint needs access to the same relay. The laptop can be off during phone-to-phone messaging.
- **Nearby phones.** A phone can discover and use a route through other joined phones. Each phone builds its own view of local Bluetooth and Wi-Fi links. There is no special host phone.
- **Saved drafts.** Press **Send** once. The device saves the message first, then retries automatically if no receipt arrives. The draft is removed when the addressed device confirms delivery or you choose **Stop retries**. This applies to individual messages. The local SOS drill runs once.

## Test two different networks

1. Use the [Windows launcher](#run-on-windows-11) and [matching APK](#join-a-room). Pick different device names. Put one phone on mobile data and the other on Wi-Fi. Choose **Automatic**.
2. Use the same eight-digit room code everywhere. Enable **Internet relay** on every participant. On Windows open **Room key → Generate → Copy key**. Alternatively use **Generate and copy key** on one phone. **Generate once.** Share the same 32 hexadecimal characters privately and keep a copy for rejoining.
3. Paste the key on the other devices. Tap **Join room** on each phone, then **Scan** on the laptop. Leave **Auto-refresh** on. Check **Devices** or the laptop relay status. With the wrong key, the online rooms are separate even when the eight digits match.
4. Tap the other device's name in **Devices** or use **Dispatch** on the laptop. To test only the remote route, choose **Internet** on Android or **Internet only** on Windows and leave per-device preferences on Automatic. Check for a matching delivery receipt. Choose the laptop by name and select **Internet** to force online delivery.
5. For a real outage test, first discover the recipient. Turn off all radios and data on the sender. Press **Send** once. Check **Saved drafts**. Restore a permitted connection and wait for the receipt. If any permitted route remains usable, Automatic may deliver right away.

**How drafts work.** The sender keeps up to 60 pending messages per room and key. The first pending message for a recipient is retried first. Manual route choices stay attached to drafts. To change one, stop retries and compose a new message. A packet already in transit can still arrive. Retries reuse the same message ID. Recent receipt IDs suppress repeats, including after a restart. Incoming ID history is bounded to 512 on Android and 256 in the browser.

Keep the phone room active. On Windows keep the local tab visible with Auto-refresh on, or click **Scan**. Closing the room or tab pauses retries. Rejoin with the same code and key to resume. Windows storage belongs to the same browser profile and local address including port. If the launcher switched ports, reopen the previous address by starting the launcher when that port is available. Private browsing, clearing site or app data, or uninstalling the app can erase drafts. Text that you have not submitted is outside this queue.

**Privacy and availability.** Use sample messages. Internet mode requires a shared key. Its [separate relay](relay/README.md) briefly holds encrypted packets, while devices retain their own drafts. Room members share a key and can impersonate each other. Device IDs and traffic metadata are visible to the service. A matching code cannot connect isolated networks without a working path. The internet route needs internet at both endpoints. A local relay phone forwards over nearby Bluetooth or Wi-Fi. It does not act as an internet gateway. No hosted service can guarantee permanent availability.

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

Use the matching **v9.0** Windows project and Android build on every device. The room supports direct phone messages, laptop delivery and relayed routes. A phone running the older protocol will not appear correctly. Version numbers are in the download names and Android app details.

## Run on Windows 11

1. Extract the whole ZIP into a new folder. Keep the subfolders together. Install [Python 3.11 or later](https://www.python.org/downloads/windows/) if needed.
2. Keep internet on for first setup. Double-click **Start-Paighaam.bat**. It creates a virtual environment and installs Bleak. You can also open this folder in Antigravity or VS Code and run `.\Start-Paighaam.bat` in the PowerShell terminal.
3. Keep the terminal open. Use the **127.0.0.1** address printed there if the browser does not open. The launcher tries 8765 and chooses a free local port if Windows denies it or the port is taken.
4. Click **Device map → My phones**. If this opens a setup guide, check that you opened the address printed by Python. Stop Python with Ctrl+C after the demo.

## Join a room

1. In **Device map → My phones**, click the laptop name and save a name such as **Study PC**. Click **+ Add device** for an eight-digit code. If the first phone already has a room code, enter those digits on the laptop instead.
2. On each Android 8+ phone, open **install/Paighaam-e-Arsal-v9.0.apk** from the packaged ZIP or the separate APK download. Choose **Update** or **Install**. If prompted, allow your file manager to install this trusted file and turn that permission off afterward. A GitHub source checkout requires building the APK separately.
3. Open **Paighaam Mesh**. Enter a different name on each phone, up to 24 characters. Enter the same eight digits on every device. Choose **Automatic**, **Bluetooth** or **Wi-Fi**. For an unencrypted local test, leave Internet relay off and the shared key empty on every device. For a remote test follow the steps above before joining. Tap **Join room**.
4. Allow Nearby devices for Bluetooth. Android 8–11 also needs location permission and Location enabled for scanning. Allow notifications for the active room indicator. Leaving the phone screen no longer ends a room. If Android ends the process, rejoin. Direct local Wi-Fi requires a shared private network. An internet route can cross different networks.
5. Press **Scan** on Windows. **Auto-refresh** starts by default. Keep the Device map tab visible. Repeated scans update the same phone. A duplicate name is detected during a scan. Leave the room on the flagged phone, change the name, rejoin and scan again. Click a phone name on Windows for a local nickname for this session. Change the shared phone name on Android.
6. To send from Windows, select a destination in **Dispatch**, type a message and press **Send**. The receipt shows the confirmed route and last six characters of the message ID. Check **Chat** on Android and **Messages** on Windows.

## What the room code does

The eight digits identify a group. Generating them gives a phone no special role. Each phone looks for local peers. Windows shows a map from the laptop’s point of view, including neighbors the phones report. Seeing two laptop links does not prove the phones have a link to one another.

| Goal | Steps |
|---|---|
| TECNO to Pixel, without a laptop | Start both phones in **Automatic** with the same code. On TECNO, open **Devices**, tap Pixel and send a message. Check the matching receipt and text in **Chat**. Repeat in the other direction. |
| Choose a phone link | On **Chat**, pick a recipient, then choose **Automatic**, **Bluetooth** or **Wi-Fi**. Automatic tries low-cost local paths, then the internet relay if enabled. A manual choice stays on that transport. |
| Phone to laptop | Open the local Python page on Windows. Use **Device map → My phones**, enter the code and press **Scan**. Leave Auto-refresh on. On Android select the laptop under **Send to** and press **Send message**. The laptop collects one pending message per phone on its next scan and acknowledges after decoding. If the receipt fails, a later scan retries it. |
| Laptop via TECNO to Pixel | In Windows choose **Pixel** as destination, then **Via TECNO**. Both hops must exist. The phone that generated the code could be either device. |

**Three phones without Windows.** Choose Bluetooth for the sender, Automatic for the middle phone and Wi-Fi for the receiver on their join screens. Leave Internet relay off. The first two must be within Bluetooth range. The middle and receiving phones need a common private LAN. After discovery, select the receiver by name and keep the message route on Automatic. The middle phone forwards from Bluetooth to Wi-Fi. Check the receipt for both hops. Local routing uses signed neighbor reports, a priority queue, nonnegative link costs and a limit of eight hops. Reports expire, so a failed link may take time to disappear.

On Android, **Devices** lists nearby phones, the local network state and the last laptop check-in. If a temporary short ID appears before the name, wait for the name check or tap **Refresh nearby phones**. **Log** records connection and delivery events. A phone receiving a message can switch apps while joined. A user-started foreground service owns the session, listens for messages and retries when radios return. Android or the manufacturer may still suspend network activity or stop the process. **Leave room** stops the service. Saved drafts and recent incoming messages remain on the device for the same room and key.

## Choose how a phone receives messages

**Automatic** prioritizes the cheapest available local path. Internet is a separate fallback shown as 25 points. That number does not measure latency. In **Device status**, use **Set for all…** to switch all listed phones together or choose a different setting under each name. For example, select **Bluetooth only** on four phones and **Wi-Fi only** on four others. Keep the phones on Automatic to switch freely from Windows. To turn off one transport inside the app, leave the room, change the phone setting and rejoin. The laptop can still check both radios during discovery. The switches control the paths used for messages.

| Experiment | What to do | What to check |
|---|---|---|
| Direct Wi-Fi | Connect both devices to a private LAN. Choose **Wi-Fi only** and scan. | A direct path costs 1. Try the phone’s private IPv4 in **Phone IP** if broadcast discovery is blocked. |
| Two Bluetooth hops | Name the phones **Hamza** and **Sara**. Enable Bluetooth on all three devices. Set both phones to **Bluetooth only** in Device status. Choose Sara as destination and **Via Hamza** as route. | The receipt should show **Study PC → Hamza → Sara**. The relay has to support Bluetooth scanning, advertising and GATT client and server roles together. Sara can leave Wi-Fi on. |
| Change the relay | Add a third phone with another name. Scan and select its name in **Route**. | The list includes possible first relays with a path to the destination. If unavailable, the draft waits for the chosen relay. |
| Failure and recovery | Pause the relay on Android, then scan. Resume and scan again. | Check **Device status** and **Connection log**. A missing signal alone cannot identify the cause. |
| SOS drill | Enter sample text and confirm **SOS drill**. | The laptop attempts a separate delivery per destination with a common ID. No emergency service is contacted. |

**Route** affects this dispatch. **Direct only** skips relays. **Bluetooth only** requires Bluetooth on every hop. **Wi-Fi only** requires Wi-Fi on every hop. **Via** selects the first relay by name. The chosen relay may receive by Wi-Fi or Bluetooth, then forwards over the next selected Bluetooth or Wi-Fi link. Only routes satisfying the destination and relay preferences are allowed.

## Reading the map

- The map shows the latest scan. The highlighted path is a preview. The receipt confirms where a message actually went. **Show all links** expands crowded maps. A reported neighbor is a candidate until the app receives an answer through it.
- A red cross means that link was unavailable in the scan. Click its badge and read **Connection log**. A failed Bluetooth probe and a working Wi-Fi connection can appear on the same phone. Verify the app build, room code, permissions and Bluetooth state. After switching Bluetooth back on, wait for the listener to recover and rescan. If needed, rejoin. Check whether the relay sees nearby phones.
- Auto-refresh waits about 6.5 seconds after an operation while the tab is visible. Each scan and its retries take additional time. The laptop contacts devices as needed, one exchange at a time. This is a room of reachable devices, with up to 24 discovered phones per scan and eight hops per route. Actual Bluetooth capacity depends on the adapter. Wi-Fi links require UDP and TCP port 43619 on a private network that allows clients to reach each other.
- Python explores loop-free routes with a min-heap. Wi-Fi costs 1 and Bluetooth costs 1–9 based on signal. Battery protection adds 4 points per relay below 30% or 9 below 15%. Ties favor fewer hops. The laptop can try three eligible routes with one message ID. If no receipt arrives, check Saved drafts before composing again.
- The app uses an eight-digit shared room code for the classroom demo. Use non-sensitive examples. Plain text can be read by relays. For optional AES-GCM text encryption generate a private 32-hex-digit key on Windows and enter it on each recipient before joining. Device names, route and telemetry stay visible. Keep codes and keys off recordings. Unencrypted local messages are also stored as plain text on the endpoints. The limit is 240 UTF-8 bytes, or 146 with encryption. The simulator has its own offline queue.
- Software tests use simulated radios and local sockets. Test actual Bluetooth and Wi-Fi on your phones before presenting. Changes limited to the Windows interface need no new APK when the protocol stays compatible.

## Source and classroom demo

- **web/topology.js** creates and edits the simulator graph. **web/engine.js** calculates routes offline. **web/studio.js** handles the diagram, guided build and packet animation. **desktop/graph.py** implements the Python algorithms.
- **desktop/mesh.py** handles discovery, graph selection, status and delivery. **web/field.js** previews routes and operates the local API. Kotlin classes **MeshActivity**, **RoomService**, **MeshRadio**, **MeshLan**, **MeshProtocol** and **Routes** implement the phone side. **Mailbox.kt** and **web/mailbox.js** provide saved queues. **Online.kt** and the browser mailbox exchange encrypted packets using **relay/worker.mjs**.
- A source-only Git checkout excludes the signed APK and private signing key. To build your own, open **android** in Android Studio with JDK 17, Android SDK 35 and Build Tools 35.0.0. In PowerShell inside **android**, run `.\gradlew.bat :app:assembleDebug`. Install **app/build/outputs/apk/debug/app-debug.apk** on each phone. A different signing key may require uninstalling the test app first.
- [One-minute class script](docs/DEMO.md) · [Software tests and physical checklist](docs/TESTS.md) · [Studio simulator and original Bluetooth to Wi-Fi relay](docs/STUDIO.md). The original relay tools use a separate protocol on port 43617. Use that mode on each phone together with the **Original relay** desktop page.
