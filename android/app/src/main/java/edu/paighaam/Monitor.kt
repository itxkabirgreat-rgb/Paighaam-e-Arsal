package edu.paighaam

data class Sample(val time:Long,val value:Int?,val state:String,val down:Boolean=false)
data class Channel(val id:String,val title:String,val unit:String,val points:List<Sample>)
data class MapEdge(val a:String,val b:String,val kind:String,val weight:Int=0)
data class MapData(val me:String,val labels:Map<String,String>,val links:List<MapEdge>,val offline:Map<String,String> = emptyMap())
data class DeskPath(val id:String,val label:String,val nodes:List<String>,val radios:String,val seen:Long){
    fun radio()=when{radios.all{it=='w'}->"Wi-Fi";radios.all{it=='b'}->"Bluetooth";else->"Mixed"}
    fun matches(choice:String)=choice=="Automatic"||choice==radio()
}

class DeskLinks(private val clock:()->Long){
    private val paths=mutableMapOf<Pair<String,String>,DeskPath>()
    @Synchronized fun record(p:MeshPacket){
        if(p.desk.isEmpty())return
        val path=DeskPath(p.desk,p.labels.first(),p.route.drop(1).reversed()+p.desk,p.radios.reversed(),clock())
        paths[p.desk to path.radios]=path
    }
    @Synchronized fun active():List<DeskPath>{
        val now=clock()
        paths.entries.removeAll{now-it.value.seen>45000}
        return paths.values.toList()
    }
}

class Monitor(private val clock:()->Long={System.currentTimeMillis()}){
    private val history=linkedMapOf<String,MutableList<Sample>>()
    private val headings=mutableMapOf<String,Pair<String,String>>()
    @Synchronized fun add(id:String,title:String,unit:String,value:Int?,state:String,down:Boolean=false){
        val now=clock()
        if(id !in history && history.size>=72){
            val expired=history.keys.firstOrNull{it.startsWith("bt:")}?:return
            history.remove(expired);headings.remove(expired)
        }
        headings[id]=title to unit
        val rows=history.getOrPut(id){mutableListOf()}
        if(rows.isNotEmpty() && rows.last().time>now)rows.clear()
        rows.add(Sample(now,value,state,down))
        while(rows.size>400 || rows.first().time<now-900000)rows.removeAt(0)
    }
    @Synchronized fun channels()=history.map{(id,rows)->
        val (title,unit)=headings.getValue(id)
        Channel(id,title,unit,rows.toList())
    }
    @Synchronized fun expiredPeerSignals(){
        val now=clock()
        for((id,rows) in history){
            if(!id.startsWith("ap:") || rows.isEmpty())continue
            if(now-rows.last().time>55000 && !rows.last().down){
                rows.add(Sample(now,null,"No fresh report",true))
            }
            while(rows.size>1 && rows.first().time<now-900000)rows.removeAt(0)
        }
    }
    @Synchronized fun bluetoothIds()=history.keys.filter{it.startsWith("bt:")}.map{it.drop(3)}
}

fun elapsed(ms:Long):String{
    val t=ms.coerceAtLeast(0)
    return when{
        t<1000->"$t ms"
        t<60000->"%.1f s".format(java.util.Locale.ROOT,t/1000.0)
        else->(t/60000).toString()+"m "+(t/1000)%60+"s"
    }
}
fun failure(code:Char)=when(code){
    'A'->"Nearby devices permission denied"
    'B'->"Bluetooth unavailable"
    'T'->"Bluetooth operation timed out"
    'N'->"Next device is no longer nearby"
    'C'->"Duplicate device identity"
    'P'->"The receiving phone is paused"
    'K'->"Text or key rejected"
    'G'->"Bluetooth service failed"
    else->"No matching receipt"
}
