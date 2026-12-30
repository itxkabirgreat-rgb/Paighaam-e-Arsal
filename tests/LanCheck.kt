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
        val voice=VoiceLan("abcde123")
        server.onVoice=voice::respond
        server.start()
        println("ready")
        while(true){
            val line=readLine()?:break
            println(voice.sync(org.json.JSONObject(line),server))
        }
        voice.close()
        println(messages.singleOrNull().orEmpty())
    } finally {server.stop()}
}
