package edu.paighaam

import java.net.HttpURLConnection
import java.net.URL
import java.util.Base64
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.SecretKeySpec
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject
import org.json.JSONArray

const val RELAY="https://paighaam-room-relay.raza-9275.chatgpt.site/v1/sync"
fun namespace(pin:String,key:String)=MessageDigest.getInstance("SHA-256")
    .digest(("arsal7|"+pin+"|"+key.lowercase(java.util.Locale.ROOT)).toByteArray())
    .joinToString(""){"%02x".format(it)}

class Envelope(pin:String,key:String){
    val room=namespace(pin,key)
    private val aes=SecretKeySpec(key.chunked(2).map{it.toInt(16).toByte()}.toByteArray(),"AES")
    init{require(key.matches(Regex("[0-9a-fA-F]{32}")))}
    private fun cipher(mode:Int,iv:ByteArray,context:String)=Cipher.getInstance("AES/GCM/NoPadding").apply{
        init(mode,aes,GCMParameterSpec(128,iv))
        updateAAD(("$room|"+context).toByteArray())
    }
    fun seal(context:String,obj:JSONObject):String{
        val iv=ByteArray(12).also{SecureRandom().nextBytes(it)}
        return Base64.getEncoder().encodeToString(iv+cipher(Cipher.ENCRYPT_MODE,iv,context).doFinal(obj.toString().toByteArray()))
    }
    fun open(context:String,box:String):JSONObject{
        val bytes=Base64.getDecoder().decode(box)
        require(bytes.size in 28..1200)
        val buf=cipher(Cipher.DECRYPT_MODE,bytes.copyOf(12),context).doFinal(bytes,12,bytes.size-12)
        return JSONObject(String(buf,Charsets.UTF_8))
    }
}
fun syncHTTP(url:String,payload:JSONObject):JSONObject{
    require(url.startsWith("https://") || url.startsWith("http://127.0.0.1:"))
    val c=URL(url).openConnection() as HttpURLConnection
    try{
        c.instanceFollowRedirects=false
        c.connectTimeout=6000;c.readTimeout=8000;c.requestMethod="POST";c.doOutput=true
        c.setRequestProperty("Content-Type","application/json")
        c.outputStream.use{it.write(payload.toString().toByteArray())}
        check(c.responseCode==200){"Relay returned "+c.responseCode}
        return c.inputStream.bufferedReader().use{input->
            val content=StringBuilder()
            val buf=CharArray(4096)
            while(true){
                val n=input.read(buf)
                if(n<0)break
                require(content.length+n<150000)
                content.append(buf,0,n)
            }
            JSONObject(content.toString())
        }
    }finally{c.disconnect()}
}

class Online(pin:String,key:String,private val me:String,private val name:String,
             private val exchange:(JSONObject)->JSONObject={syncHTTP(RELAY,it)}){
    private val box=Envelope(pin,key)
    var peerKind:(String,Boolean)->Unit={_,_->}
    private val receipts=linkedMapOf<String,JSONObject>()
    private fun packet(target:String,mid:String,kind:String,data:JSONObject)=JSONObject()
        .put("target",target).put("id",mid).put("kind",kind)
        .put("box",box.seal("$me|$target|$mid|$kind",data))
    fun sync(drafts:List<Draft>,accept:(String,String,String)->Boolean,
             confirmed:(String,String)->Unit):Map<String,String>{
        val send=JSONArray()
        val pending=receipts.keys.take(8)
        pending.forEach{send.put(receipts[it])}
        for(d in drafts.take(12-pending.size)){
            send.put(packet(d.to,d.mid,"msg",JSONObject().put("name",name).put("wire",d.wire)))
        }
        val profile=box.seal("$me|profile",JSONObject().put("name",name).put("type","phone"))
        val answer=exchange(JSONObject().put("me",me).put("room",box.room).put("profile",profile).put("send",send))
        val peers=mutableMapOf<String,String>()
        val online=answer.getJSONArray("peers")
        val incoming=answer.getJSONArray("incoming")
        pending.forEach{receipts.remove(it)}
        for(i in 0 until online.length())runCatching{
            val row=online.getJSONObject(i)
            val id=row.getString("device")
            require(peerPattern.matches(id) && id!=me)
            val profileData=box.open("$id|profile",row.getString("box"))
            val n=profileData.getString("name")
            require(n.length in 1..24 && n.none(Char::isISOControl))
            peerKind(id,profileData.optString("type")=="laptop")
            peers[id]=n
        }
        for(i in 0 until incoming.length())runCatching{
            val row=incoming.getJSONObject(i)
            val id=row.getString("id")
            val from=row.getString("sender")
            val kind=row.getString("kind")
            require(id.matches(Regex("[0-9a-f]{16}")) && peerPattern.matches(from) && from!=me)
            val data=box.open("$from|$me|$id|$kind",row.getString("box"))
            if(kind=="ack" && data.optBoolean("ok"))confirmed(id,from)
            if(kind=="msg"){
                val sender=data.getString("name")
                require(sender.length in 1..24 && sender.none(Char::isISOControl))
                if(accept(id,data.getString("wire"),"$sender → $name · Internet")){
                    receipts["$from|$id"]=packet(from,id,"ack",JSONObject().put("ok",true))
                }
            }
        }
        return peers
    }
    fun needsAck()=receipts.isNotEmpty()
}
