package edu.paighaam

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.util.UUID
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

const val PORT = 43617
const val MAX_FRAME = 2048

fun privateIp(text: String): Boolean {
    val parts = text.split(".")
    if (parts.size != 4 || parts.any { !it.matches(Regex("0|[1-9][0-9]{0,2}")) || it.toInt() > 255 }) return false
    return parts[0] == "10" || (parts[0] == "192" && parts[1] == "168") ||
        (parts[0] == "172" && parts[1].toInt() in 16..31)
}

// Keep the UI restricted to private Wi-Fi. JVM tests exercise the transport on loopback.
private fun localTarget(ip: String) = privateIp(ip) || ip == "127.0.0.1"

// Each wire message is one line of UTF-8. JSON escapes newlines inside the text.
data class Packet(val id: String, val code: String, val to: String, val text: String) {
    init {
        require(id.matches(Regex("[0-9a-f]{16}")) && code.matches(Regex("[0-9]{8}")))
        require(to == "relay" || to == "final")
        require(text.isNotBlank() && text.toByteArray().size <= 240)
    }
    fun frame(): ByteArray {
        val data = JSONObject().put("id", id).put("code", code).put("to", to).put("text", text)
        return (data.toString() + "\n").toByteArray()
    }
    companion object {
        fun new(code: String, text: String) =
            Packet(UUID.randomUUID().toString().replace("-", "").takeLast(16), code, "final", text)

        fun parse(bytes: ByteArray): Packet {
            val data = JSONObject(String(bytes, Charsets.UTF_8))
            return Packet(data.getString("id"), data.getString("code"), data.getString("to"), data.getString("text"))
        }
    }
}

// Reassemble bytes before decoding. A Bluetooth fragment may split a Unicode character.
class Fragments {
    private val buffer = ByteArrayOutputStream()
    fun add(part: ByteArray): Packet? {
        require(part.isNotEmpty() && buffer.size() + part.size <= MAX_FRAME)
        val end = part.indexOf(10.toByte())
        require(end == -1 || end == part.lastIndex)
        buffer.write(part)
        if (end == -1) return null
        val bytes = buffer.toByteArray()
        buffer.reset()
        return Packet.parse(bytes)
    }
}

private fun readLineBytes(input: InputStream, limit: Int): ByteArray {
    val data = ByteArrayOutputStream()
    val deadline = System.nanoTime() + 3_000_000_000L
    while (data.size() < limit && System.nanoTime() < deadline) {
        val value = input.read()
        require(value != -1) { "Connection closed" }
        if (value == 10) return data.toByteArray()
        data.write(value)
    }
    error("Frame too large or incomplete")
}

// D = destination accepted it. X = rejected. F = delivery unconfirmed.
fun forward(ip: String, packet: Packet, port: Int = PORT, connect: () -> Socket = { Socket() }): String {
    require(localTarget(ip) && packet.to == "final")
    return try {
        connect().use { socket ->
            socket.connect(InetSocketAddress(ip, port), 2200)
            socket.soTimeout = 2600
            socket.getOutputStream().write(packet.frame())
            val answer = String(readLineBytes(socket.getInputStream(), 32), Charsets.US_ASCII)
            when (answer) {
                "D" + packet.id -> "D"
                "X" + packet.id -> "X"
                else -> "F"
            }
        }
    } catch (_: Exception) { "F" }
}

// Retain the most recent 512 IDs during this session. A retry receives the same receipt.
class Inbox(private val code: String, private val key: String = "", private val onNew: (Packet) -> Unit) {
    private val seen = LinkedHashSet<String>()
    @Synchronized fun accept(packet: Packet): String {
        if (packet.code != code || packet.to != "final") return "X" + packet.id
        // A keyed session requires authenticated ciphertext on every message.
        val clear = try {
            if (key.isEmpty()) {
                require(!packet.text.startsWith("pae1."))
                packet
            } else {
                require(key.matches(Regex("[0-9a-fA-F]{32}")) && packet.text.startsWith("pae1."))
                val raw = Base64.getDecoder().decode(packet.text.substring(5))
                require(raw.size > 28)
                val aes = Cipher.getInstance("AES/GCM/NoPadding")
                val bytes = key.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
                aes.init(Cipher.DECRYPT_MODE, SecretKeySpec(bytes, "AES"), GCMParameterSpec(128, raw, 0, 12))
                aes.updateAAD(packet.id.toByteArray())
                packet.copy(text=String(aes.doFinal(raw, 12, raw.size-12), Charsets.UTF_8))
            }
        } catch (_: Exception) { return "X" + packet.id }
        if (packet.id !in seen) {
            onNew(clear)
            seen.add(packet.id)
            if (seen.size > 512) seen.remove(seen.first())
        }
        return "D" + packet.id
    }
}

// Only listen on the selected Wi-Fi address. Closing the server unblocks accept().
class Receiver(private val inbox: Inbox) {
    @Volatile private var open = true
    private val server = ServerSocket()
    fun stop() {
        open = false
        server.close()
    }
    fun run(ip: String, port: Int = PORT, onReady: () -> Unit) {
        require(localTarget(ip))
        server.use {
            it.reuseAddress = true
            it.bind(InetSocketAddress(InetAddress.getByName(ip), port), 8)
            onReady()
            while (open) {
                val peer = try { it.accept() } catch (e: SocketException) { if (!open) break else throw e }
                peer.use { socket ->
                    try {
                        socket.soTimeout = 2500
                        val packet = Packet.parse(readLineBytes(socket.getInputStream(), MAX_FRAME))
                        if (open) {
                            val reply = inbox.accept(packet)
                            socket.getOutputStream().write((reply + "\n").toByteArray())
                        }
                    } catch (_: Exception) { /* Discard malformed or incomplete input. */ }
                }
            }
        }
    }
}

// This is the bridge between the two transports. Only a complete packet reaches this point.
class Relay(private val code: String, private val ip: String, private val log: (String) -> Unit,
            private val send: (String, Packet) -> String = { target, packet -> forward(target, packet) }) {
    private val receipts = linkedMapOf<String, String>()

    @Synchronized fun handle(packet: Packet): String {
        if (code != packet.code) return "X" + packet.id
        receipts[packet.id]?.let { return it }
        log("Bluetooth received  ·  " + if (packet.text.startsWith("pae1.")) "Encrypted message" else packet.text)
        if (packet.to == "final" && !localTarget(ip)) return "N" + packet.id
        val status = if (packet.to == "relay") "R" else send(ip, packet)
        if (status == "D" || status == "R") {
            if (receipts.size >= 512) receipts.remove(receipts.keys.first())
            receipts[packet.id] = status + packet.id
        }
        if (packet.to == "final") log(when (status) {
            "D" -> "Forwarded  ·  destination confirmed"
            "X" -> "Receiver rejected the code or key"
            else -> "No Wi-Fi receipt  ·  check receiver"
        })
        return status + packet.id
    }
}
