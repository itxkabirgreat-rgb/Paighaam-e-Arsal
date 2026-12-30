package edu.paighaam

// No laptop participates. Use real TCP loopback and substitute a byte pipe for Bluetooth.
fun checkPhones(){
    val pin="12345678"
    val key="00112233445566778899aabbccddeeff"
    val received=mutableListOf<String>()
    val names=mutableMapOf<String,String>()
    fun phone(id:String,title:String,secret:String=key)=
        MeshRouter(id,pin,secret,{"75|1|"+encoded(title)+"|"},{_,_,_->error("unexpected relay")},{},
            {text,path,_->received.add("$text · $path")}).apply{
                localName=title
                sawPeer={id,name->names[id]=name}
            }
    val a=phone("aabb0011","TECNO")
    val b=phone("aabb0022","Pixel")
    val server=MeshLan("127.0.0.1",b.id,pin,{},b::process)
    fun tcp(bytes:ByteArray)=sendLan("127.0.0.1","127.0.0.1",bytes,1)
    try{
        server.start()
        val hello=a.direct(b.id,"Unknown",null,listOf("Wi-Fi")){_,bytes->tcp(bytes)}
        check(hello.second=="Pixel" && names[a.id]=="TECNO" && names[b.id]=="Pixel")
        check(a.lastLaptop==0L && b.lastLaptop==0L)
        check(a.direct(b.id,"Pixel","سلام",listOf("Wi-Fi")){_,bytes->tcp(bytes)}.first=="Wi-Fi")
        check(received.single()=="سلام · TECNO → Pixel · Wi-Fi")
        val attempts=mutableListOf<String>()
        val result=a.direct(b.id,"Pixel","lost receipt",listOf("Wi-Fi","Bluetooth")){via,bytes->
            attempts.add(via)
            if(via=="Wi-Fi"){tcp(bytes);error("receipt lost")}
            b.process(bytes,via)
        }
        check(result.first=="Bluetooth" && received.size==2 && attempts.size==2)
        b.direct(a.id,"TECNO","reply",listOf("Bluetooth")){via,bytes->a.process(bytes,via)}
        check(received.last().contains("Pixel → TECNO · Bluetooth"))
        check(!a.waiting() && !b.waiting())
        val wrong=phone("aabb0033","Test","")
        check(runCatching{wrong.direct(b.id,"Pixel","plaintext",listOf("Wi-Fi")){_,data->tcp(data)}}.isFailure)
        check(runCatching{a.direct(wrong.id,"Test","wrong device",listOf("Wi-Fi")){_,data->tcp(data)}}.isFailure)
        b.paused=true
        check(runCatching{a.direct(b.id,"Pixel","paused",listOf("Wi-Fi")){_,data->tcp(data)}}.isFailure)
        check(received.size==3)
    } finally{server.stop()}
    System.err.println("PASS · direct phone TCP, Bluetooth pipe, signed names, ciphertext, pause, wrong recipient and lost receipt")
}
