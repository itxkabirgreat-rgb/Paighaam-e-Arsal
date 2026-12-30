package edu.paighaam

fun main(){
    var time=1000L
    val history=Monitor{time}
    history.add("wifi","Wi-Fi","dBm",-48,"Connected")
    time+=2500
    history.add("wifi","Wi-Fi","dBm",null,"No Wi-Fi",true)
    time+=2500
    history.add("wifi","Wi-Fi","dBm",-56,"Connected")
    check(history.channels().single().points.map{it.value}==listOf(-48,null,-56))
    check(history.channels().single().points[1].down)
    repeat(480){
        time+=2500
        history.add("wifi","Wi-Fi","dBm",-72,"Connected")
    }
    check(history.channels().single().points.size==361)
    val desks=DeskLinks{time}
    val p=MeshPacket(randomId(),listOf("A","bb00bb00"),"probe","","",listOf("PC","Phone"),"b","cc00cc00")
    desks.record(p);desks.record(p.copy(radios="w"))
    check(desks.active().map{it.id}.distinct().size==1)
    check(desks.active().map{it.radio()}.toSet()==setOf("Bluetooth","Wi-Fi"))
    time+=46000
    check(desks.active().isEmpty())
    check(cost(-48)==3 && cost(-100)==9 && cost(-30)==1)
    var doc="{}"
    val m=Mailbox(doc){doc=it;true}
    val d=Draft(randomId(),"cc00cc00","PC","Automatic","Hello",time)
    m.schedule(d)
    check(m.finish(d.mid,"ee00ee00","Wrong",time)==null)
    check(m.finish(d.mid,d.to,"Phone → PC · Bluetooth",time+350)!=null)
    val restored=Mailbox(doc){doc=it;true}
    check(restored.queued().isEmpty())
    check(restored.sent().single().getString("path").contains("Bluetooth"))
    val legacy=d.copy(to="A",via="Laptop")
    restored.schedule(legacy)
    restored.assignLegacy(d)
    check(Mailbox(doc){false}.queued().single()==d)
    check(elapsed(350)=="350 ms")
    println("PASS · signal gaps and retention, unified desktop, device expiry and stored receipts")
}
