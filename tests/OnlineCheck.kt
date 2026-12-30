package edu.paighaam

import org.json.JSONObject

// The Python integration test supplies transport over stdin so it can simulate a dropped receipt.
fun main(){
    val pin=readLine()!!
    val key=readLine()!!
    val me="bb00bb00"
    val client=Online(pin,key,me,"Test Pixel"){out->
        println(out.toString())
        JSONObject(readLine()!!)
    }
    var disk="{}"
    val inbox=Mailbox("{}"){disk=it;true}
    var count=0
    val router=MeshRouter(me,pin,key,{""},{_,_,_->error("Unexpected radio")},{},
        {text,_,_->check(text=="offline پیغام");count++})
    router.saveReceived=inbox::accept
    var laptop=""
    var delivered=false
    var out:Draft?=null
    while(true){
        when(readLine() ?: return){
            "reply"->{
                val mid=randomId()
                out=Draft(mid,laptop,"My laptop","Internet",router.protect(mid,"Received پیغام"),0)
            }
            "sync"->Unit
            else->return
        }
        val peers=client.sync(listOfNotNull(out),router::acceptWire){id,source->
            check(id==out?.mid && source==laptop)
            delivered=true
            out=null
        }
        if(peers.isNotEmpty())laptop=peers.keys.single()
        check(Mailbox(disk){false}.history().size==count)
        println("OK $count $delivered")
    }
}
