package edu.paighaam

import java.net.ServerSocket
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

// Runs the same socket, reassembly and relay code as the APK on a desktop JVM.
// Use loopback only. No Android device or other network host is needed.
fun main() {
    val ip = "127.0.0.1"
    val code = "12345678"
    check(privateIp("192.168.0.1") && !privateIp("8.8.8.8") && !privateIp("192.168.1.999"))
    val port = ServerSocket(0).use { it.localPort }
    val received = mutableListOf<String>()
    val receiver = Receiver(Inbox(code) { received.add(it.text) })
    val ready = CountDownLatch(1)
    val thread = thread(isDaemon = true) { receiver.run(ip, port) { ready.countDown() } }
    check(ready.await(4, TimeUnit.SECONDS))
    val relay = Relay(code, ip, {}) { target, packet -> forward(target, packet, port) }
    val text = "اسلام علیکم 🌍\nTest"
    val p = Packet("9876543210abcdef", code, "final", text)
    try {
        val parts = Fragments()
        val bytes = p.frame()
        for (b in bytes.dropLast(1)) check(parts.add(byteArrayOf(b)) == null)
        check(parts.add(byteArrayOf(10)) == p)
        check(relay.handle(p) == "D" + p.id)
        check(received == listOf(text))
        check(relay.handle(p) == "D" + p.id)
        check(forward(ip,p,port) == "D" && received.size == 1)
        check(forward(ip,p.copy(code="00000000"),port) == "X")
        val local = Packet("34567890abcdef12", code, "relay", "Laptop to B")
        check(relay.handle(local) == "R" + local.id)
        check(relay.handle(p.copy(code="00000000")) == "X" + p.id)
        check(Relay(code,"",{}).handle(p) == "N" + p.id)
        check(runCatching { Fragments().add(ByteArray(2049)) }.isFailure)
        check(received.size == 1)
        println("PASS: UTF-8 fragments, relay-only, real TCP forwarding, reply, duplicate, rejection, bounds")
    } finally {
        receiver.stop()
        thread.join(3000)
    }
    check(!thread.isAlive)
    check(forward(ip,p,port) == "F")
    println("PASS: shutdown and unreachable receiver")
}
