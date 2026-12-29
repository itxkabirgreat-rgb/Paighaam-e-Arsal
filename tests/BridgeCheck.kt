package edu.paighaam

import kotlin.concurrent.thread
import java.net.ServerSocket
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

// Local test adapter. stdin replaces only the BLE radio. The relay uses a real TCP socket.
fun main() {
    val code = "12345678"
    val ip = "127.0.0.1"
    val port = ServerSocket(0).use { it.localPort }
    val messages = mutableListOf<Packet>()
    val ready = CountDownLatch(1)
    val receiver = Receiver(Inbox(code) { messages.add(it) })
    val listener = thread(isDaemon = true) { receiver.run(ip, port) { ready.countDown() } }
    check(ready.await(5, TimeUnit.SECONDS))
    val relay = Relay(code, ip, {}) { host, packet -> forward(host, packet, port) }
    println(port)
    val fragments = Fragments()
    val chunk = ByteArray(20)
    try {
        while (true) {
            val length = System.`in`.read(chunk)
            if (length == -1) break
            val packet = fragments.add(chunk.copyOf(length)) ?: continue
            println(relay.handle(packet))
        }
    } finally {
        receiver.stop()
        listener.join(3000)
    }
    check(messages.size == 2)
    check(messages.first().text == "پہلا پیغام 🌙")
    println("PASS: 2 unique messages confirmed")
}
