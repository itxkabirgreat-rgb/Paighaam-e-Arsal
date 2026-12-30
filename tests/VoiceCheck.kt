package edu.paighaam

import org.json.JSONArray
import org.json.JSONObject

// The phone hub sees opaque snapshots, never SDP or audio. Check that a
// multi-part update travels over a real socket only to its named recipient.
fun main(){
    val room="a".repeat(64)
    val ip="127.0.0.1"
    val a="abcde123"
    val b="bb22aa00"
    fun snapshot(id:String,to:String):JSONObject{
        val parts=JSONArray()
        repeat(4){n->
            parts.put(JSONObject().put("id","c".repeat(15)+n).put("target",to)
                .put("box","z".repeat(900)).put("kind","msg"))
        }
        return JSONObject().put("me",id).put("room",room).put("profile","p".repeat(128)).put("send",parts)
    }
    val server=MeshLan(ip,a,"12345678",{}, {_,_->error("Wrong parser")})
    val left=VoiceLan(a)
    val right=VoiceLan(b)
    try{
        server.onVoice=left::respond
        server.start()
        val mine=snapshot(a,b)
        val theirs=snapshot(b,a)
        left.sync(mine,server)
        right.sync(theirs,null)
        val response=voiceExchange(ip,ip,VOICE_PREFIX+theirs)
        check(response.startsWith(VOICE_PREFIX))
        right.respond(response)
        for((payload,hub) in listOf(mine to left,theirs to right)){
            val inbox=hub.sync(payload,null).getJSONArray("incoming")
            check(inbox.length()==4)
            val part=inbox.getJSONObject(1)
            check(part.getString("sender")!=payload.getString("me") && part.getString("box").length==900)
        }
        val observer=left.respond(VOICE_PREFIX+snapshot("22222222",b))
        check(JSONObject(observer.removePrefix(VOICE_PREFIX)).getJSONArray("send").length()==0)
        check(runCatching{left.respond(VOICE_PREFIX+theirs.put("room","wrong"))}.isFailure)
        check(runCatching{readMeshLine(("x".repeat(MAX_FRAME+1)+"\n").byteInputStream())}.isFailure)
        check(runCatching{readMeshLine((VOICE_PREFIX+"x".repeat(VOICE_LIMIT)+"\n").byteInputStream())}.isFailure)
        check(runCatching{voiceExchange(ip,"8.8.8.8",VOICE_PREFIX+"{}")}.isFailure)
        println("PASS · Kotlin phone snapshots, local TCP, recipient filtering, room and frame bounds")
    }finally{server.stop();left.close();right.close()}
}
