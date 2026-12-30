"use strict";
const guide=[
  ['Simulator','Race two routes','In the original seven-device mesh, choose Compare and Race packets. “The mint path takes three hops and costs 7. The gold path uses only two hops but costs 11. We choose the lowest sum.” Play Dijkstra to see the distances change. Run the outage drill on B to show the backup route and automatic recovery.','index'],
  ['Simulator','Build a shortcut','Choose Guided build. Add phone H and connect A to H with weight 1. Connect H to G with weight 2. “Dijkstra adds the weights along each path. The new route costs 3, so it wins over the original 7.” Disconnect H and send a packet. Watch it travel from A through B and E to G.','index'],
  ['Device map','Show two Bluetooth hops','Choose Simulation. The two links through Relay cost 2 + 3 = 5. Turn on Direct Bluetooth, then lower the relay battery to 10%. Compare paths and try Laptop Wi-Fi. Under My phones, choose Add device to connect real phones by name.','field'],
  ['Device map','Cross two networks','Join the same room with Internet relay on. Generate one key and share it privately. Use Wi-Fi on one phone and mobile data on the other. Pick a device by name and check the receipt.','field'],
  ['Device map','Recover a saved draft','Discover a phone, disconnect all sender links and send a short message. Show Saved drafts. Restore a connection and wait for confirmation without pressing Send again. Keep Auto-refresh on.','field'],
  ['Mesh routing','Start with one packet','“Each device is a vertex. Each link is an edge. The numbers tell us the delay.” Send a packet and disconnect B. The route changes from 5 ms through B to 8 ms through C.','mesh'],
  ['Queue','Show a blackout','“With both relays down there is no route. We hold the packet until a link returns.” Click Queue packet, then reconnect C. Use Load example on the queue page to explain SOS priority.','messages'],
  ['Hybrid relay','Switch the transport','“A is my laptop. B receives the message by Bluetooth and forwards it to C over Wi-Fi.” Switch Direct Wi-Fi on. Now A can reach C in one hop.','hybrid'],
  ['Failure lab','Show a weak point','“In this graph, D connects two groups.” Reset the example, disconnect D and point out the two groups. Undo the change to join them again.','failures']
];
toolbar('<a class="btn" href="tour.html">'+icon('play')+'Guided demo</a>');
root.innerHTML=`<div class="pair"><section class="card"><h2>${icon('book')} Your one-minute explanation</h2>
<p>Paighaam-e-Arsal finds a way to deliver a message when a connection fails. A simulation shows how the graph changes. The Windows app can also send a real message through one or more Android relays.</p>
${guide.map(([name,action,copy,url],i)=>'<details '+(i?'':'open')+'><summary>0'+(i+1)+' &nbsp; '+action+'</summary><p>'+copy+'</p><a class="textBtn" href="'+linkTo(url)+'">'+name+' →</a></details>').join('')}</section>
<section class="card"><h2>${icon('play')} Short film · 25 seconds</h2>
<video src="intro.mp4#t=0.6" controls playsinline muted preload="metadata" aria-label="Silent animation of all six routing examples"></video>
<p>Use the guided demo to pause between examples or change a route yourself. Choose Analyze route on either diagram to copy it to the algorithm arena. Undo brings your previous network back.</p>
<div class="rule"></div><h3>During a video call</h3><p>Keep laptop Wi-Fi on for the call. Use the simulated switches or choose a named relay and set its connection to Bluetooth only.</p>
<a href="field.html" class="textBtn">Live setup ${icon('arrow')}</a></section></div>
<section class="card mt"><div class="between"><h2>${icon('stack')} What the code does</h2><a class="textBtn" href="algorithms.html">Algorithm arena ${icon('arrow')}</a></div>
<p>V counts devices. E counts links. These time bounds refer to the Python implementations, excluding the written explanation of each step.</p>
${[
 ['Dijkstra · O((V + E) log V)','Find the path with the lowest total delay using a min-heap. All delays here are positive.'],
 ['Bellman–Ford · O(VE + V²)','Exchange estimates one round at a time, up to V − 1 rounds. A round scans the links and copies the distance array.'],
 ['Prim · O(V + E log V)','Grow the cheapest network from a starting device. Restart in each disconnected group.'],
 ['Kruskal · O(V + E log E)','Sort by cost. Use union-find to add a link only when it connects two separate groups.'],
 ['Depth-first search · O(V + E)','Track how far back a branch can reach. A device is critical when removing it increases the number of connected groups. A bridge is a link with that property.'],
 ['Lists, arrays and dictionaries','Each device ID maps to a linked list of neighbors. An array stores the shortest known delay to each device.'],
 ['Queue, set and stack','Insert SOS messages before normal messages. Each priority is first in, first out. The receiver checks recent IDs in a set. Undo pops the latest network snapshot from a stack.'],
 ['TCP and Bluetooth','The device map can use Bluetooth Low Energy from A to B and B to C. TCP can carry a message directly over the local network. The original relay also supports Bluetooth followed by Wi-Fi. Only a matching receipt counts as delivery.']
].map(([k,v])=>'<details><summary>'+k+'</summary><p>'+v+'</p></details>').join('')} </section>`;
