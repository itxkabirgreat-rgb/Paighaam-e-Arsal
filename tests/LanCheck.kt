package edu.paighaam

// Exercise the same UDP discovery and TCP framing as the phone on a
// private address owned by the test computer. Exit when stdin closes.
fun main(args:Array<String>){
    val pin=args[1]
    val messages=mutableListOf<String>()
    val c=MeshRouter("abcde123",pin,"",{"75|1|"+encoded("Guest")+"|"},{_,_,_->error("unexpected relay")},
        {},{text,_,_->messages.add(text)})
    val server=MeshLan(args[0],"abcde123",pin,{},c::process)
    try {
        server.start()
        println("ready")
        readLine()
        println(messages.single())
    } finally {server.stop()}
}
