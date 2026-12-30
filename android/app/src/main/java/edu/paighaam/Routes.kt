package edu.paighaam

import org.json.JSONObject
import java.util.PriorityQueue
import java.util.UUID

data class Contact(val id:String,val cost:Int,val wifi:Boolean)
data class HopPath(val nodes:List<String>,val radios:String,val cost:Int){
    fun title(names:(String)->String)=nodes.joinToString(" → ",transform=names)
    fun transport()=radios.map{if(it=='w')"Wi-Fi" else "Bluetooth"}.joinToString(" → ")
}
fun contacts(weights:String):List<Contact> = weights.split(',').mapNotNull{
    if(!it.matches(Regex("[a-f0-9]{8}[1-9w]")))null
    else Contact(it.take(8),it.last().digitToIntOrNull()?:1,it.last()=='w')
}.take(48)

// Each phone builds its own directed link-state table from authenticated directory replies.
class PhoneGraph(private val me:String,private val clock:()->Long={System.currentTimeMillis()}){
    private data class Row(val expires:Long,val peers:List<Contact>,val penalty:Int,val paused:Boolean)
    private val rows=mutableMapOf<String,Row>()
    @Synchronized fun record(id:String,links:String,battery:Int=100,paused:Boolean=false){
        if(id!=me && rows.size>=48 && id !in rows)return
        rows[id]=Row(clock()+55000,contacts(links),when{battery<15->9;battery<30->4;else->0},paused)
    }
    @Synchronized fun links():Map<String,List<Contact>>{
        val time=clock()
        return rows.filterValues{it.expires>=time && !it.paused}.mapValues{it.value.peers}
    }
    @Synchronized fun routes(target:String="",choice:String="Automatic",limit:Int=3):List<HopPath>{
        val now=clock()
        rows.keys.filter{rows.getValue(it).expires<now}.forEach{rows.remove(it)}
        val q=PriorityQueue(compareBy<HopPath>({it.cost},{it.radios.length},{it.radios.count{c->c=='b'}},{it.nodes.joinToString()}))
        q.add(HopPath(listOf(me),"",0))
        val seen=mutableMapOf<String,Int>()
        val result=mutableListOf<HopPath>()
        while(q.isNotEmpty()){
            val path=q.remove()
            val u=path.nodes.last()
            val row=rows[u]
            if(row?.paused==true)continue
            if(u==target){
                result.add(path)
                if(result.size>=limit)break
                continue
            }
            if(seen.getOrDefault(u,0)>=(if(target.isEmpty())1 else limit))continue
            seen[u]=seen.getOrDefault(u,0)+1
            if(target.isEmpty() && u!=me){
                result.add(path)
                if(result.size>=24)break
            }
            if(path.nodes.size>=9 || row==null)continue
            for(link in row.peers){
                if(link.id in path.nodes)continue
                val via=if(link.wifi)"Wi-Fi" else "Bluetooth"
                if(choice!="Automatic" && choice!=via)continue
                q.add(HopPath(path.nodes+link.id,path.radios+(if(link.wifi)"w" else "b"),
                    path.cost+link.cost+(if(u==me)0 else row.penalty)))
            }
        }
        return result
    }
}

fun randomId()=UUID.randomUUID().toString().replace("-","").take(16)
data class Report(val name:String,val battery:Int,val weights:String,val paused:Boolean,val signal:String="-")
class PhoneRoutes(private val pin:String,private val me:String,private val title:String,
                  private val names:(String)->String,
                  private val hop:(String,Boolean,ByteArray,Int)->String){
    private fun exchange(path:HopPath,kind:String,id:String,text:String):String{
        require(path.nodes.first()==me && path.nodes.size in 2..9 && path.radios.length==path.nodes.size-1)
        val r=path.nodes.joinToString(".")
        val labels=path.nodes.joinToString("."){encoded(if(it==me)title else names(it))}
        val h=path.radios
        val proof=mac(pin,"links|$h|$id|$r|$kind|$labels|$text")
        val raw=JSONObject().put("i",id).put("r",r).put("k",kind).put("l",labels)
            .put("t",text).put("s",proof).put("h",h).toString().toByteArray()
        val packet=MeshPacket.parse(raw,pin)
        val response=hop(path.nodes[1],h.first()=='w',raw,h.length)
        require(packet.checked(pin,response)){"Missing or incorrect receipt"}
        val reply=response.dropLast(11)
        if(reply.matches(Regex("F[a-f0-9]{8}[A-Z]")) && reply.last()!='P')throw HopError(reply.last())
        return reply
    }
    fun query(path:HopPath):Report{
        val a=exchange(path,"directory",randomId(),"").split('|')
        require(a.size in 5..6 && a[0]=="N")
        val name=decoded(a[1])
        require(name.length in 1..24 && name.none(Char::isISOControl))
        return Report(name,a[2].toInt(),a[3],a[4]=="1",a.getOrElse(5){"-"})
    }
    fun deliver(path:HopPath,id:String,text:String):Boolean=exchange(path,"peer",id,text)=="D"
}
