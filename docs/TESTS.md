# Verification and rehearsal

## Simulator checks

Run the following from the extracted project folder with Python and Node.js installed.

```powershell
python -m unittest discover -s tests -v
python tests/check_ports.py
```

The simulator tests compare Python and browser route costs for all 128 online and offline combinations in the seven-device mesh. They cover the shortcut exercise, removal, validation, a fully disconnected graph, the 16-device limit and curves around intermediate devices. They also check that each generated web page has its local assets.

The presentation tests in **tests/check_experiments.js** compare both algorithms with exhaustive simple-path results on 200 seeded graphs. They check alternate routes and the result of every suggested relay and link outage, including disconnected devices. The fixed examples cover tied paths, the absence of an alternative, weighted packet progress and the order of Dijkstra visits. The test also verifies that the drill does not modify the input graph.

## Phase 2 checks

Run the Python test command below. The additional 11 tests include 288 comparisons of the Python and browser route choices, pause detection, BLE chunks, duplicate letters, retries, the local HTTP endpoint and room-specific discovery. Radio behavior is substituted for these tests.

The classroom APK was compiled with Kotlin 2.0.21 and Android SDK 35, packaged with AAPT2, D8 and zipalign and verified with apksigner (v2 and v3). No physical radios were connected for these checks. The following optional tests use the Kotlin compiler, JDK 17, a local org.json 20240303 JAR named json.jar and Node.js 22+. Run from the project root with TCP and UDP 43619 free.

```powershell
kotlinc android/app/src/main/java/edu/paighaam/Network.kt android/app/src/main/java/edu/paighaam/MeshProtocol.kt android/app/src/main/java/edu/paighaam/MeshLan.kt tests/MeshCheck.kt tests/LanCheck.kt tests/EncryptionCheck.kt -cp json.jar -include-runtime -d mesh-checks.jar
python tests/mesh_bridge.py "mesh-checks.jar;json.jar"
python tests/lan_check.py "mesh-checks.jar;json.jar"
java -cp "mesh-checks.jar;json.jar" edu.paighaam.EncryptionCheckKt $(node tests/encrypt.js)
```

The first check replaces Bluetooth with a pipe and processes packets with real Kotlin relay instances. The second uses real TCP and UDP sockets confined to loopback. The third passes browser ciphertext to the Android inbox. All three leave physical hardware testing open.

## Physical Phase 2 checklist

- Start C with Wi-Fi and BLE, B with only BLE, and the laptop with BLE. Confirm B can see C and that a scan finds both phones.
- Send to C using Via B. Confirm that B logs forwarding, C shows the right text once and the same six-character receipt suffix appears on A and C.
- Pause B from the Android app, scan and check the reason. Resume B. Try a full stop to compare an unreported outage. Allow about 14 seconds for old beacons to expire, then scan again.
- Restore the laptop’s private Wi-Fi link to C. Scan and compare paths in Automatic mode. Confirm the actual receipt shows LAN.
- Send an SOS drill using sample data and compare the laptop’s result with each active phone.

## Original Studio checks

From the project root, run the following with Python 3.11 or newer.

```powershell
python -m unittest discover -s tests -v
```

The original 25 tests cover every switch combination, shortest paths, invalid inputs, fragment size, Unicode, delivery receipts, direct fallback, basic local HTTP request checks, video seeking, and a browser-style POST through the Python application to a real loopback TCP receiver.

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

Browser checks covered all ten pages, the two route diagrams, switching off B during a send, complete outage and retry, direct Wi-Fi with the relay off, graph editing and undo, copying the disconnected mesh into the arena, removing D to split the graph, SOS priority and duplicate rejection, history playback, and the main diagrams at a 385-pixel viewport. The hosted preview disables hardware sending.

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

Windows 11 radio drivers, BLE advertising support, Android permission behavior, Wi-Fi client isolation and actual latency depend on the specific devices. Keep both Android apps in the foreground. Optional AES-GCM protects the message text only. Use sample messages.
