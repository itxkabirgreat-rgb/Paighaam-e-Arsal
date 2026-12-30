package edu.paighaam

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.util.concurrent.*

const val VOICE_LIMIT = 16384
const val VOICE_PREFIX = "V9|"

// Signaling only. Audio never uses this socket. Limit the larger frame allowance
// to the voice prefix and leave the original message parser's limit intact.
fun readMeshLine(input:InputStream):ByteArray {
    val buf=ByteArrayOutputStream()
    val deadline=System.nanoTime()+4_000_000_000L
    var limit=MAX_FRAME
    while(buf.size()<=limit && System.nanoTime()<deadline){
        val b=input.read()
        require(b>=0)
        if(b==10)return buf.toByteArray()
        buf.write(b)
        if(buf.size()==3 && buf.toString("US-ASCII")==VOICE_PREFIX)limit=VOICE_LIMIT
    }
    error("Frame too long")
}

private fun JSONObject.onlyFor(peer:String):JSONObject{
    val packets=getJSONArray("send")
    val result=JSONArray()
    for(i in 0 until packets.length()){
        val p=packets.getJSONObject(i)
        if(p.getString("target")==peer)result.put(p)
    }
    return JSONObject().put("me",getString("me")).put("room",getString("room"))
        .put("profile",getString("profile")).put("send",result)
}

// The desktop initiates all local requests so it needs no inbound firewall
// exception. Both ends advertise a short-lived sealed snapshot on each poll.
class VoiceLan(private val me:String):AutoCloseable {
    private val pool=Executors.newFixedThreadPool(4)
    private val peers=linkedMapOf<String,Pair<Long,JSONObject>>()
    @Volatile private var own:JSONObject?=null
    private var last=0L
    private fun now()=System.nanoTime()/1000000
    @Synchronized private fun observe(row:JSONObject):String{
        val mine=checkNotNull(own)
        require(now()-last<10000 && row.getString("room")==mine.getString("room"))
        val other=row.getString("me")
        require(peerPattern.matches(other) && other!=me)
        require(row.getString("profile").length in 40..512 && row.getJSONArray("send").length()<=12)
        if(peers.size<24 || peers.containsKey(other))peers[other]=now() to row.onlyFor(me)
        return other
    }
    @Synchronized fun respond(line:String):String{
        val id=observe(JSONObject(line.removePrefix(VOICE_PREFIX)))
        return VOICE_PREFIX+checkNotNull(own).onlyFor(id)
    }
    fun sync(data:JSONObject,lan:MeshLan?):JSONObject{
        require(data.getString("me")==me && data.toString().length<VOICE_LIMIT)
        synchronized(this){
            check(!pool.isShutdown)
            last=now()
            own=data
            peers.entries.removeAll{last-it.value.first>6000}
        }
        if(lan!=null){
            val jobs=lan.peerIds().take(12).map{id->Callable{
                runCatching{
                    val text=lan.voice(id,VOICE_PREFIX+data.onlyFor(id))
                    require(text.startsWith(VOICE_PREFIX))
                    val row=JSONObject(text.removePrefix(VOICE_PREFIX))
                    require(row.getString("me")==id)
                    observe(row)
                }
            }}
            pool.invokeAll(jobs,1200,TimeUnit.MILLISECONDS)
        }
        val people=JSONArray()
        val incoming=JSONArray()
        synchronized(this){
            for((id,entry) in peers){
                val row=entry.second
                people.put(JSONObject().put("device",id).put("box",row.getString("profile")))
                val items=row.getJSONArray("send")
                for(i in 0 until items.length()){
                    val part=items.getJSONObject(i)
                    if(incoming.length()<64)incoming.put(JSONObject().put("sender",id)
                        .put("id",part.optString("id")).put("box",part.optString("box")).put("kind","msg"))
                }
            }
        }
        return JSONObject().put("peers",people).put("incoming",incoming)
    }
    @Synchronized override fun close(){own=null;peers.clear();pool.shutdownNow()}
}

fun voiceExchange(source:String,remote:String,text:String):String{
    require((privateIp(source)&&privateIp(remote)) || (source=="127.0.0.1" && remote==source))
    val wire=text.toByteArray()
    require(text.startsWith(VOICE_PREFIX) && wire.size<=VOICE_LIMIT)
    return Socket().use{s->
        s.bind(InetSocketAddress(source,0))
        s.connect(InetSocketAddress(remote,MESH_PORT),650)
        s.soTimeout=900
        s.getOutputStream().write(wire+10.toByte())
        String(readMeshLine(s.getInputStream().buffered()),Charsets.UTF_8)
    }
}
