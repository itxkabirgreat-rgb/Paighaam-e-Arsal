package edu.paighaam

// Exercise the same UDP discovery and TCP framing as the phone on a
// private address owned by the test computer. Exit when stdin closes.
fun main(args:Array<String>){
    val pin=args[1]
    val messages=mutableListOf<String>()
    val c=MeshRouter('C',pin,"",{"4b10000"},{_,_,_->error("unexpected relay")},
        {if(it.startsWith("Delivered"))messages.add(it)})
    val server=MeshLan(args[0],'C',pin,{},c::process)
    try {
        server.start()
        println("ready")
        readLine()
        println(messages.single())
    } finally {server.stop()}
}
