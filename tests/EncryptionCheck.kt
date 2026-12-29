package edu.paighaam

// Read a test packet made with the browser's Web Crypto function.
fun main(args: Array<String>) {
    val delivered = mutableListOf<String>()
    val inbox = Inbox("12345678", "000102030405060708090a0b0c0d0e0f") { delivered.add(it.text) }
    val msg = Packet("0102030405060708", "12345678", "final", args[0])
    check(inbox.accept(msg) == "D" + msg.id)
    check(inbox.accept(msg) == "D" + msg.id)
    check(inbox.accept(msg.copy(id="0000000000000000")).startsWith("X"))
    check(inbox.accept(msg.copy(text="Plain")).startsWith("X"))
    check(Inbox("12345678") { error("Unexpected delivery") }.accept(msg).startsWith("X"))
    check(delivered == listOf("Hello from A • پیغام"))
    println("PASS: encrypted browser text, duplicate handling, ID binding, plain text rejection")
}
