package edu.paighaam

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.view.WindowManager
import android.widget.*
import java.net.Inet4Address
import java.security.SecureRandom
import kotlin.concurrent.thread

class MainActivity : Activity() {
    private lateinit var column: LinearLayout
    private lateinit var roles: LinearLayout
    private lateinit var roleButtons: List<Button>
    private lateinit var hints: TextView
    private lateinit var privateKey: EditText
    private lateinit var code: EditText
    private lateinit var address: EditText
    private lateinit var body: EditText
    private lateinit var action: Button
    private lateinit var events: TextView
    private var receiver: Receiver? = null
    private var radio: Radio? = null
    private var role = 0
    private var version = 0
    private var running = false
    private val sessionCode = (SecureRandom().nextInt(90_000_000) + 10_000_000).toString()
    private val light = Color.rgb(237,244,255)
    private val muted = Color.rgb(163,180,210)
    private val cyan = Color.rgb(108,222,255)
    private val panel = Color.rgb(18,30,51)

    private fun dp(n: Int) = (resources.displayMetrics.density * n).toInt()
    private fun shape(vararg colors: Int) = GradientDrawable(GradientDrawable.Orientation.TL_BR, colors).apply {
        cornerRadius = dp(14).toFloat()
    }
    private fun <T: View> add(item: T, top: Int = 12): T {
        column.addView(item, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(top) })
        return item
    }
    private fun label(value: String, size: Int = 15, color: Int = muted) = add(TextView(this).apply {
        text = value
        textSize = size.toFloat()
        setTextColor(color)
        setLineSpacing(dp(3).toFloat(), 1f)
    })
    private fun field(prompt: String, numeric: Boolean = false) = add(EditText(this).apply {
        setTextColor(light)
        setHintTextColor(muted)
        hint = prompt
        textSize = 16f
        setSingleLine(true)
        inputType = if (numeric) InputType.TYPE_CLASS_NUMBER else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        background = shape(panel, panel)
        setPadding(dp(16), dp(16), dp(16), dp(16))
    })
    private fun button(caption: String) = Button(this).apply {
        text = caption
        isAllCaps = false
        setTextColor(light)
        textSize = 14f
        typeface = Typeface.DEFAULT_BOLD
    }
    private fun log(message: String) {
        events.text = ("•  " + message + "\n\n" + events.text).take(2200)
    }
    private fun wifiLink(): Pair<Network, String>? {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return null
        @Suppress("DEPRECATION")
        for (net in cm.allNetworks) {
            if (cm.getNetworkCapabilities(net)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) != true) continue
            val addr = cm.getLinkProperties(net)?.linkAddresses?.firstOrNull { it.address is Inet4Address }
            val ip = addr?.address?.hostAddress
            if (ip != null && privateIp(ip)) return net to ip
        }
        return null
    }

    // Keep the outgoing socket on Wi-Fi even when Android uses mobile data for internet.
    private fun sendOnWifi(ip: String, packet: Packet): String {
        val network = wifiLink()?.first ?: return "F"
        return forward(ip, packet) { network.socketFactory.createSocket() }
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val scroll = ScrollView(this)
        scroll.setBackgroundColor(Color.rgb(7,13,26))
        column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(21), dp(25), dp(21), dp(42))
        }
        scroll.addView(column)
        scroll.setOnApplyWindowInsetsListener { view, insets ->
            @Suppress("DEPRECATION")
            view.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop,
                insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            insets
        }
        setContentView(scroll)
        label("P A I G H A A M   ·   E   ·   A R S A L    /    L I V E", 13, cyan).typeface = Typeface.DEFAULT_BOLD
        label("Device console", 30, light).typeface = Typeface.DEFAULT_BOLD
        roles = add(LinearLayout(this), 22)
        roleButtons = listOf("Receiver", "Relay", "Wi-Fi test").mapIndexed { index, name ->
            button(name).apply {
                setPadding(0,0,0,0)
                roles.addView(this, LinearLayout.LayoutParams(0,dp(48),1f).apply { marginEnd=dp(4) })
                setOnClickListener { if (role != index) select(index) }
            }
        }
        hints = label("")
        label("SESSION CODE   /   8 DIGITS", 12, cyan)
        code = field("Receiver code", true)
        code.setText(sessionCode)
        privateKey = field("Optional key from A (32 hex digits)").apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            isSaveEnabled = false
        }
        address = field("Receiver IPv4 address")
        body = field("Test message")
        body.setText("Hello from the relay")
        action = add(button("Start receiver"), 18)
        action.setOnClickListener { if (running) stop() else start() }
        label("Keep the app open on a private network. Messages use plain text unless sender and receiver set the same optional key.", 13)
        label("SESSION LOG", 12, cyan)
        events = label("", 15, light)
        events.setTextIsSelectable(true)
        select(0)
    }

    private fun select(index: Int) {
        role = index
        roleButtons.forEachIndexed { i, b ->
            b.background = if (i == role) shape(Color.rgb(38,88,183), Color.rgb(53,94,213)) else shape(panel,panel)
        }
        privateKey.visibility = if (index == 0) View.VISIBLE else View.GONE
        address.visibility = if (index == 0) View.GONE else View.VISIBLE
        body.visibility = if (index == 2) View.VISIBLE else View.GONE
        if (index != 0 && code.text.toString() == sessionCode) code.setText("")
        if (index == 0 && code.text.isBlank()) code.setText(sessionCode)
        address.hint = if (index == 1) "Receiver IP (omit for BLE only)" else "Receiver IPv4 address"
        hints.text = when (index) {
            0 -> "Receiver  ·  Start listening on Wi-Fi. Copy the code and the IP shown below to the other devices."
            1 -> "Relay  ·  Enter the receiver’s code and IP. For Bluetooth only, choose any eight digits and use them on the laptop."
            else -> "Relay  ·  Test the second hop. Send a text directly to the receiver over local Wi-Fi."
        }
        update(false)
    }
    private fun update(active: Boolean) {
        running = active
        roleButtons.forEach { it.isEnabled = !active }
        for (field in listOf(code, address, body, privateKey)) field.isEnabled = !active
        action.isEnabled = role != 2 || !active
        action.text = if (active) {
            if (role == 2) "Sending…" else "Stop session"
        } else listOf("Start receiver", "Start relay", "Send via Wi-Fi")[role]
        action.background = if (active) shape(panel, panel) else shape(Color.rgb(32,130,221), Color.rgb(80,76,235))
        if (active) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
    private val permissions = arrayOf(Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT)
    private fun start() {
        val key = privateKey.text.toString().trim()
        if (role == 0 && key.isNotEmpty() && !key.matches(Regex("[0-9a-fA-F]{32}"))) {
            privateKey.error = "Enter 32 hex digits or leave blank"; return
        }
        val pin = code.text.toString()
        val ip = address.text.toString().trim()
        if (!pin.matches(Regex("[0-9]{8}"))) { code.error = "Enter eight digits"; return }
        if ((role == 2 || (role == 1 && ip.isNotEmpty())) && !privateIp(ip)) {
            address.error = "Use the private IPv4 address shown on the receiver"; return
        }
        if (role == 1 && Build.VERSION.SDK_INT >= 31 && permissions.any {
                checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }) {
            requestPermissions(permissions, 9)
            return
        }
        val token = ++version
        fun report(message: String) = runOnUiThread { if (version == token) log(message) }
        update(true)
        try {
            when (role) {
                0 -> {
                    val local = wifiLink()?.second ?: error("Connect to a private Wi-Fi network first")
                    val server = Receiver(Inbox(pin, key) { report("Received  ·  " + it.text + "  /  " + it.id.takeLast(6)) })
                    receiver = server
                    thread(isDaemon = true) {
                        try {
                            server.run(local) { report("Listening  ·  " + local + "   /   TCP " + PORT) }
                        } catch (e: Exception) {
                            runOnUiThread { if (version == token) stop("Receiver stopped. " + e.message) }
                        }
                    }
                }
                1 -> {
                    log("Starting Bluetooth…")
                    radio = Radio(this, Relay(pin, ip, ::report, ::sendOnWifi), ::report)
                    radio?.start()
                }
                2 -> {
                    val text = body.text.toString().trim()
                    require(text.isNotBlank() && text.toByteArray().size <= 240) { "Use 1–240 UTF-8 bytes" }
                    val packet = Packet.new(pin, text)
                    thread(isDaemon = true) {
                        val result = when (sendOnWifi(ip, packet)) {
                            "D" -> "Destination confirmed  ·  " + packet.id.takeLast(6)
                            "X" -> "Check the receiver’s code and leave its optional key blank for this test."
                            else -> "Unconfirmed. Check IP, code and Wi-Fi."
                        }
                        runOnUiThread { if (version == token) { log(result); update(false) } }
                    }
                }
            }
        } catch (e: Exception) { stop(e.message ?: "Could not start this role") }
    }
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, results)
        if (requestCode == 9 && role == 1 && !running) {
            if (results.size == 2 && results.all { it == PackageManager.PERMISSION_GRANTED }) start()
            else log("Allow Nearby devices in app settings to relay.")
        }
    }
    private fun stop(reason: String = "Session stopped") {
        ++version
        radio?.stop()
        receiver?.stop()
        radio = null
        receiver = null
        update(false)
        log(reason)
    }
    override fun onStop() {
        if (running) stop("Session paused. Start again when ready.")
        super.onStop()
    }
}
