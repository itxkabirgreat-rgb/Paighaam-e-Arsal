package edu.paighaam

fun main(){
    checkPhones()
    val pin="12345678"
    val ids=(1..6).map{it.toString().padStart(8,'0')}
    val routers=mutableMapOf<String,MeshRouter>()
    val accepted=mutableListOf<String>()
    for((i,id) in ids.withIndex()){
        val next=ids.getOrNull(i+1)?.plus("3").orEmpty()
        routers[id]=MeshRouter(id,pin,"",{"80|0|"+encoded("Phone "+(i+1))+"|"+next},
            {target,raw,_->routers.getValue(target).process(raw,"Bluetooth")},{},
            {text,path,_->accepted.add("$text ($path)")})
    }
    for(router in routers.values){
        router.wifiForward={target,raw,_->routers.getValue(target).process(raw,"Wi-Fi")}
    }
    println(advert(pin,ids.first()))
    for(line in generateSequence(::readLine)){
        when(line){
            "pause"->{routers.getValue(ids.first()).paused=true;println("paused")}
            "history"->println(accepted.joinToString(" / "))
            "reply"->println(routers.getValue(ids.last()).queue("Received · شکریہ"))
            "waiting"->println(routers.getValue(ids.last()).waiting())
            else->{
                val result=routers.getValue(line.take(8)).process(line.drop(8).toByteArray(),"Bluetooth")
                val pages=StringBuilder()
                var i=0
                while(true){
                    val part=pageOf(result,i++)
                    check(part.length<=20)
                    pages.append(part.removePrefix("+"))
                    if(!part.startsWith("+"))break
                }
                check(pages.toString()==result)
                println(result)
            }
        }
    }
}
