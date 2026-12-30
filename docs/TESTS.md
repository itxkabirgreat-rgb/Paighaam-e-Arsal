# Verification and rehearsal

## Simulator checks

Run the following from the extracted project folder with Python and Node.js installed.

```powershell
python -m unittest discover -s tests -v
python tests/check_ports.py
```

The simulator tests compare Python and browser route costs for all 128 online and offline combinations in the seven-device mesh. They cover the shortcut exercise, removal, validation, a fully disconnected graph, the 16-device limit and curves around intermediate devices. They also check that each generated web page has its local assets.

The presentation tests in **tests/check_experiments.js** compare both algorithms with exhaustive simple-path results on 200 seeded graphs. They check alternate routes and the result of every suggested relay and link outage, including disconnected devices. The fixed examples cover tied paths, the absence of an alternative, weighted packet progress and the order of Dijkstra visits. The test also verifies that the drill does not modify the input graph.

## Device map checks

The Python suite covers automatic routing, choice of relay, four dual-radio phones, per-device preferences, case and Unicode name collisions, repeated scans, pause detection, Bluetooth paging, retries, receipt checks, the HTTP endpoint and room discovery. It substitutes simulated radios. Run the commands above.

To exercise the browser with six simulated phones, install Playwright separately with `python -m pip install playwright` and `python -m playwright install chromium`, then run `python tests/check_device_map.py`. This optional test starts a temporary localhost server and needs no phone permissions.

The classroom APK was compiled with Kotlin 2.0.21 and Android SDK 35, packaged with AAPT2, D8 and zipalign and verified with apksigner (v2 and v3). No physical radios were connected for these checks. The following optional tests use the Kotlin compiler, JDK 17, a local org.json 20240303 JAR named json.jar and Node.js 22+. Run from the project root with TCP and UDP 43619 free.

```powershell
kotlinc android/app/src/main/java/edu/paighaam/Network.kt android/app/src/main/java/edu/paighaam/MeshProtocol.kt android/app/src/main/java/edu/paighaam/MeshLan.kt android/app/src/main/java/edu/paighaam/VoiceLan.kt android/app/src/main/java/edu/paighaam/Routes.kt android/app/src/main/java/edu/paighaam/Mailbox.kt android/app/src/main/java/edu/paighaam/Online.kt android/app/src/main/java/edu/paighaam/Monitor.kt tests/MonitorCheck.kt tests/VoiceCheck.kt tests/DeliveryCheck.kt tests/OnlineCheck.kt tests/MeshCheck.kt tests/PhoneCheck.kt tests/LanCheck.kt tests/EncryptionCheck.kt -cp json.jar -include-runtime -d mesh-checks.jar
python tests/mesh_bridge.py "mesh-checks.jar;json.jar"
python tests/lan_check.py "mesh-checks.jar;json.jar"
java -cp "mesh-checks.jar;json.jar" edu.paighaam.EncryptionCheckKt $(node tests/encrypt.js)
```

The first check replaces Bluetooth with a byte pipe and exercises Kotlin relay instances. It also checks direct phone messaging over TCP loopback, including retry after a lost receipt, sender names, an incorrect recipient, a paused phone and encrypted text. The second uses real TCP and UDP sockets confined to loopback. The third passes browser ciphertext to the Android inbox. All three leave physical hardware testing open.

## Room and draft tests

Run the following with the same JARs and Node.js 24. The phone test checks a Bluetooth hop followed by a Wi-Fi hop, pause and reconnection, persistence across simulated restarts, loss of an acknowledgement, duplicate filtering, stale links and failed storage.

```powershell
java -cp "mesh-checks.jar;json.jar" edu.paighaam.DeliveryCheckKt
java -cp "mesh-checks.jar;json.jar" edu.paighaam.MonitorCheckKt
java -cp "mesh-checks.jar;json.jar" edu.paighaam.VoiceCheckKt
node tests/check_relay.mjs
node relay/server.mjs
```

Keep the local relay running. In a second PowerShell terminal, run the following with Playwright and Chromium installed.

```powershell
python tests/check_online.py "mesh-checks.jar;json.jar"
python tests/check_voice.py "mesh-checks.jar;json.jar"
```

This test passes synthetic encrypted traffic between the real desktop page and the Kotlin online client through the worker, with the phone HTTP exchange provided by the test harness. It checks key isolation, a failed send, browser reload, a lost acknowledgement, retries, replies and clearing received text. It uses localhost by default. To explicitly test a deployment, set **PAIGHAAM_RELAY** to its full HTTPS sync URL first. Stop the local server with Ctrl+C.

## Voice verification

The voice test opens the desktop and bundled phone screen in two Chromium contexts with test microphones. It checks that the receiver has no captured track before acceptance, tests decline, reverses the call, and verifies nonzero received audio energy and RTP packets in both directions. It checks mute, hangup, microphone release and local isolation. The local test uses a Kotlin TCP listener. The internet test uses the configured relay with synthetic devices. The browser harness substitutes the Android activity bridge. Use `--offline` or `--online` after the classpath to run one mode.

On loopback-only CI, set `VOICE_LOOPBACK=1` for the test. A local test STUN responder supplies real ports to Chromium. For the local-only check the test exposes them as host candidates. This is outside the packaged application. It exercises WebRTC on one host and cannot validate NAT traversal, hardware audio or vendor permissions.

## Physical device checklist

- Test two real phones on different networks. Leave one on Wi-Fi and use mobile data on the other. Enable Internet relay, share the room code and key and open Voice calls on both. Verify speech both ways, decline, mute, Android speaker selection and hangup. Repeat with Windows. For a local-only test disable mobile data, use a common Wi-Fi network without internet and select Offline test on both. Check that leaving the screen releases the microphone.

- Check that one laptop appears with multiple transports, even after switching the connection. Send to it from Android and compare the receipt with the incoming message on Windows. Verify that another laptop in the room does not collect the message.
- Enable **Offline test** on all devices. Select Bluetooth only. Disable the receiving radio, send once and restore it. Check **Signals**, **Map** and the log. Test the same flow over local Wi-Fi and again with a joined hotspot. Compare the access point reading on the client with the report shown on Windows.
- Use a 15-minute signal window for a longer run. Inspect a live sample, a missed check and the next recovery. Timestamps and measured values should reflect actual radio and network reports. Run this on each target phone. The JVM tests cover logic and data retention with synthetic samples and virtual radios.


- Run the different-network test in README.md. Use **Internet only** for one message to rule out nearby Bluetooth. Then choose Automatic, interrupt all sender connections, send once and reconnect. Check that one copy arrives. Repeat with a restart and the original room credentials.
- Test a three-phone local relay with Windows closed. Verify both hops on the receipt. For a cancellation test, disconnect before submitting, stop retries and reconnect.


- With Windows closed, join two phones using the same eight digits. Test direct phone messaging with both phones on a private LAN. Turn off Wi-Fi on both phones, select Bluetooth and send in both directions.
- Keep the room active and switch apps for several minutes on one phone. Check the foreground notification, delivery receipts and the device list when you return. Disable and restore the radios one at a time, then verify discovery returns.


- Use matching desktop and phone builds. Join with different names and the same code. Confirm that the map updates on each scan. Rename a phone to match another, scan, then correct the name and scan again.
- Put four phones on Automatic with both radios available. Use **Set for all…** to choose Bluetooth, then Wi-Fi. Send to each and compare the transport on each receipt. Mix the settings and try a route that the selection disallows.
- Leave Bluetooth on and turn off laptop Wi-Fi. Pick a destination and a named relay. Confirm that the relay logs forwarding, the receiver displays the text once and the ID suffix matches. Send a reply from the phone and wait for the laptop receipt.
- Pause a relay and scan. Resume and repeat. Switch apps, lock the screen, then send another message. Verify delivery after unlocking. Use Leave room to stop the listener and allow up to 55 seconds for cached route reports to expire.
- Restore the private LAN, scan, choose Automatic and compare paths. Run an SOS drill with sample text and check each reachable phone separately.

## Original Studio checks

From the project root, run the following with Python 3.11 or newer.

```powershell
python -m unittest discover -s tests -v
```

The original checks cover every switch combination, shortest paths, invalid inputs, fragment size, Unicode, delivery receipts, direct fallback, basic local HTTP request checks, video seeking, and a browser-style POST through the Python application to a real loopback TCP receiver.

The new tests also exercise critical nodes, bridges, isolated groups, editable costs, the authenticated graph endpoint and 120 seeded networks. With Node.js available, the last test compares the Python and browser implementations and checks SOS ordering. Run `python tests/check_ports.py` separately with port 8765 initially free for the normal, occupied and simulated Windows denial cases.

The original Studio Android project was built with Gradle 8.9, Kotlin 2.0.21, Android Gradle Plugin 8.7.3, SDK 35 and Build Tools 35.0.0. The APK passed apksigner verification. This is a debug APK for classroom use.

Three additional JVM checks used the same transport classes as the app. They require a Kotlin compiler, a Java runtime and the org.json 20240303 JAR. On Windows, put that JAR at the project root as json.jar before running these optional commands.

```powershell
kotlinc android/app/src/main/java/edu/paighaam/Network.kt tests/RadioCheck.kt tests/BridgeCheck.kt tests/EncryptionCheck.kt -cp json.jar -include-runtime -d checks.jar
java -cp "checks.jar;json.jar" edu.paighaam.RadioCheckKt
python tests/check_bridge.py "checks.jar;json.jar"
java -cp "checks.jar;json.jar" edu.paighaam.EncryptionCheckKt $(node tests/encrypt.js)
```

The first check exercises reassembly, TCP forwarding, rejection, duplicate suppression, shutdown and a missing receiver. The second passes Python’s 20-byte writes through a local pipe to Kotlin, then uses an actual TCP socket to reach the Kotlin receiver. It includes Urdu text, a retry through the direct route and a wrong session code. A pipe stands in for the Bluetooth radio.

The third check uses the same encryption function as the browser via Node.js 24. Kotlin decrypts a Unicode message, prevents duplicate display, rejects a changed ID and rejects a plain message in a keyed session. Test keys are synthetic and never used by the app.

The desktop browser check used six simulated phones, a named relay, duplicate names, radio changes, an incoming reply and a narrow mobile layout. Physical radio tests remain separate.

## Optional Original relay rehearsal

| Check | Pass condition |
|---|---|
| C starts Receiver | A private IPv4 address appears in the log. |
| B sends Wi-Fi test | C displays the text, and B shows confirmation. |
| B starts Relay | Android shows Bluetooth ready. |
| A sends Bluetooth only | B displays the text and A confirms B. C stays unchanged. |
| A sends Through relay | C displays the text and A confirms C through B. |
| A sends Automatic on the same Wi-Fi | A reports A → C. |
| A sends Automatic without a LAN path, with Bluetooth on | A reports A → B → C. |
| Stop C and send Through relay | A reports unconfirmed. |
| Start C again, verify the IP and code, and retry | A receives a matching confirmation. |

Windows 11 radio drivers, BLE advertising support, Android permission behavior, Wi-Fi client isolation and actual latency depend on the specific devices. For the separate Original relay tool, keep both Android apps in the foreground. Optional AES-GCM protects the message text only. Use sample messages.
