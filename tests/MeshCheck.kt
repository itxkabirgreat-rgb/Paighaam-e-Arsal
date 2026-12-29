package edu.paighaam

// A pipe replaces radios, preserving the actual relay and receipt code on every hop.
fun main(){
    val room="12345678"
    check(advert(room,'C',70).length==36)
    val map=mutableMapOf<Char,MeshRouter>()
    val accepted=mutableListOf<String>()
    val rows=mapOf('B' to "5000300",'C' to "4b10020",'D' to "4600001",'E' to "5600000")
    for(id in IDS){
        map[id]=MeshRouter(id,room,"",{ rows.getValue(id) },
           {next,raw,_->map.getValue(next).process(raw,"Bluetooth")},
           {msg->if(msg.startsWith("Delivered"))accepted.add("$id "+msg)})
    }
    println(advert(room,'C',70))
    for(line in generateSequence(::readLine)){
        if(line=="pause"){map.getValue('B').paused=true;println("paused");continue}
        if(line=="history"){println(accepted.joinToString(" / "));continue}
        val response=map.getValue(line.first()).process(line.drop(1).toByteArray(),"Bluetooth")
        check(response.length<=20)
        println(response)
    }
}
