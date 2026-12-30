package edu.paighaam

// Exercise the Android routing and persistence code without an emulator or radio.
fun main(){
    val a="11111111"; val b="22222222"; val c="33333333"
    val names=mapOf(a to "Pixel", b to "Middle", c to "TECNO")
    val pin="47201788"
    var now=1000L
    val graph=PhoneGraph(a){now}
    val shown=mutableListOf<String>()
    val routers=mutableMapOf<String,MeshRouter>()
    var receiverDisk="{}"
    fun start(id:String){
        val name=names.getValue(id)
        val inbox=Mailbox(receiverDisk){receiverDisk=it;true}
        routers[id]=MeshRouter(id,pin,"",
            {"80|1|"+encoded(name)+"|"+if(id==b)c+"w" else ""},
            {target,raw,_->routers.getValue(target).process(raw,"Bluetooth")},{},
            {text,path,_->shown.add("$text $path")}).apply{
                localName=name
                reading={"h,-62"}
                saveReceived=inbox::accept
                wifiForward={target,raw,_->routers.getValue(target).process(raw,"Wi-Fi")}
            }
    }
    start(b);start(c)
    val engine=PhoneRoutes(pin,a,names.getValue(a),names::getValue){to,wifi,raw,_->
        routers.getValue(to).process(raw,if(wifi)"Wi-Fi" else "Bluetooth")
    }
    graph.record(a,b+"3")
    val report=engine.query(graph.routes(b).first())
    check(report.name=="Middle" && report.signal=="h,-62")
    graph.record(b,report.weights,report.battery,report.paused)
    check(graph.routes(c).single().radios=="bw")
    check(graph.routes(c,"Wi-Fi").isEmpty() && graph.routes(c,"Bluetooth").isEmpty())
    check(engine.query(graph.routes(c).single()).name=="TECNO")
    graph.record(a,"")
    check(graph.routes(c).isEmpty())
    var disk="{}"
    fun restore()=Mailbox(disk){disk=it;true}
    val d=Draft(randomId(),c,"TECNO","Automatic","Hello",now)
    restore().schedule(d)
    val mail=restore()
    check(mail.queued().single()==d)
    check(!mail.remove(d.mid,b) && !mail.remove(randomId(),c))
    graph.record(a,b+"3")
    val route=graph.routes(c).single()
    routers.getValue(c).paused=true
    check(!engine.deliver(route,d.mid,d.wire))
    routers.getValue(c).paused=false
    check(engine.deliver(route,d.mid,d.wire))
    // The first receipt was lost. Restart both ends, then retry the same packet.
    start(c)
    val saved=restore().queued().single()
    check(engine.deliver(route,saved.mid,saved.wire))
    check(shown.size==1 && shown.single().contains("Hello Pixel → Middle → TECNO"))
    check(mail.remove(saved.mid,saved.to) && restore().queued().isEmpty())
    graph.record(a,b+"3,"+c+"3,"+c+"w")
    check(graph.routes(c).first().radios=="w")
    graph.record(b,c+"w",10)
    check(graph.routes(c).last().cost==13)
    now+=56000
    check(graph.routes(c).isEmpty())
    check(runCatching{Mailbox("{}"){false}.schedule(d)}.isFailure)
    check(namespace(pin,"ab".repeat(16))!=namespace(pin,"cd".repeat(16)))
    println("PASS · Android phone relay, route changes, pause, lost receipt, restart, disk failure and expiry")
}
