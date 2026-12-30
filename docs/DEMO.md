# Paighaam-e-Arsal · One-minute presentation

## Opening

“Paighaam-e-Arsal shows how a message can reach another device even when its usual route fails. I’ll demonstrate the routing algorithm first, then explain how the same idea works on our laptop and phones.”

## A quick opening demo

Start with the default mesh. If you already edited it, use the bookmark to save your work first. Select **Mesh network** in the example menu to reload the sample.

1. **Compare → Race packets.** “The green packet goes A → B → E → G. Its total is 2 + 3 + 2 = 7. The gold packet goes A → D → G and costs 6 + 5 = 11. The route with more hops wins by 4 simulated milliseconds.”
2. **Dijkstra → Play steps.** “A starts at zero. Dijkstra visits the closest device whose distance is still undecided. Each time, it checks whether going through that device can make a neighboring route cheaper.” Pause at B. The cost to E becomes 2 + 3 = 5. G later gets 5 + 2 = 7.
3. **Outage drill → Device B → Run drill.** “If B disappears, the path through D still works. Once B returns, the cheaper path is available again.” The example restores itself. Click **Build** to continue.

Use the speed control for a slower explanation. To keep a video call running, leave the laptop online and trigger the outage in the simulator.

## Build a shortcut in one minute

Open **Start-Simulator.html → Guided build → Start guided build**. The exercise loads a fresh mesh. Use **Undo** to step back through your changes afterward.

| What to do | What to say |
|---|---|
| Point to A → B → E → G. | “Each device is a vertex and each connection is an edge. The numbers represent simulated delay. Our current path costs 2 + 3 + 2, which is 7.” |
| Click **Add device**. Choose Phone, A, and weight 1. | “Phone H has only one connection. We still need a link to the destination.” |
| Choose **Connect**. Set H to G with weight 2 and confirm. | “Dijkstra finds the smallest total weight. A → H → G costs 1 + 2, which is 3. Watch the highlighted route change.” |
| Click **Disconnect H**, then **Send packet**. | “H is offline. The packet can still reach G through B and E. The cost returns to 7.” |
| Open **Event log**. | “Here is the change in the route and the simulated delivery receipt.” |

For another example, finish the exercise and click the weight **2** between A and B. Change it to **9**. The minimum cost becomes **11**. Two routes now tie, A → D → G and A → C → F → G. Undo the edit before repeating the demo.

## Real-device demonstration

1. Enable **Offline test** on all devices. Join the phones with Bluetooth selected. Scan on the laptop and use Bluetooth only for the message.
2. Show **Map**, then **Signals**. Explain that −48 dBm has weight 3, while −60 dBm has weight 5. The readings come from the receiver.
3. Switch off Bluetooth on the destination, press **Send** once, then restore Bluetooth. Find the saved message and show its updated receipt. The elapsed time includes the outage.
4. For a second demonstration, leave the rooms, enable the internet relay using one shared key and join again on different networks. A matching laptop ID keeps the local and internet paths under the same name.

## Optional Bluetooth example in Device map

1. Choose **Simulation**. The laptop can reach Receiver through Relay. The two links cost 2 + 3 = 5.
2. Enable **Direct Bluetooth**. The direct link costs 7. Turn on **Relay at 10%**. With battery protection the relay route now costs 14 and direct wins at 7.
3. Turn on **Laptop Wi-Fi**. The direct link costs 1. Click **Compare paths** and explain the scores.
4. **Reset demo**. Click **Disconnect Relay**, select a reason and confirm. Reconnect the phone. Add a new device using your own name and a weight. Try the same name again to show the error.
5. For real phones, open **My phones**, scan and select a destination. Pick an available relay by name. Show the phone message and the matching receipt. Change **Device status → Set for all…** to switch transports. A Wi-Fi-only path requires all the selected links to be on the LAN.

## Demonstrate the two original diagrams

| Action | What to say |
|---|---|
| Choose All tools → Mesh routing. Open the information button. | “Each device is a vertex. A connection is an edge. Its weight is the delay. Through B the total is 2 plus 3, or 5 milliseconds. Through C it’s 8. Dijkstra picks B.” |
| Send a test packet. Switch B off immediately. | “We lost the faster route. A retries through C, so delivery is still possible.” |
| Switch C off. Queue two packets. Reconnect B. | “Now there’s no path. A queue keeps both messages. The first one in is the first one sent when a route returns.” |
| Open Hybrid relay. Switch Direct Wi-Fi on. | “Here A is my laptop, B is the relay phone and C is the receiver. With laptop Wi-Fi off, B bridges Bluetooth to Wi-Fi. If A can reach C directly, B is unnecessary.” |

## Continue if you have another minute

1. Click **Analyze route** after disconnecting B. Both shortest-path algorithms should report 8 ms. Press **Reset** in the arena to load the seven-device network.
2. Explain that delay and construction cost are different. On the default network the fastest route takes 10 ms. Prim and Kruskal each connect all seven devices at a total cost of 12 units.
3. In **Failure lab** disconnect D to split the network into A, B, C and E, F, G. Restore the links.
4. Open **Message queue**. Start with an empty outbox. Click **Load example**. The last message entered is an SOS, so it leaves first. Click **Try duplicate** on a receipt. Show the blocked counter under **Activity & replay**.

## Explain the Original relay page

1. **Bluetooth.** “Python splits the laptop’s message into small pieces. B joins them back together and checks the session code.”
2. **Wi-Fi.** “B sends text to C’s local address using TCP. C remembers the message ID in a set, so a retry doesn’t display it twice.”
3. **Relay.** “B automatically forwards the message, then passes C’s confirmation back to the laptop. A Bluetooth write alone isn’t proof that C got it.”

## Be ready for these questions

**Why Dijkstra?** The diagram uses nonnegative delays. Dijkstra finds the path with the lowest total delay, even when that path has several links. Our heap implementation takes O((V + E) log V) time on a simple graph.

**What does self-healing mean here?** The simulator changes routes after a failure. Original relay in Automatic mode tries one direct connection and one fallback relay for each send. The pilot has three real devices.

**Can a message travel with no internet?** Yes, if Bluetooth connects A and B and local Wi-Fi connects B and C. Without any complete path, a message has to wait. For real messages, press Send once. The app saves the draft and retries when a permitted route returns. For separate networks, enable Internet relay with the same shared key on both devices.

**What was tested?** The graph, the queue, the Android build and local TCP communication between Python and Kotlin were tested in software. Describe actual Bluetooth delivery only after testing on the phones.
