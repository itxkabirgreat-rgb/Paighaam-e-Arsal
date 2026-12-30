package edu.paighaam

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import org.json.JSONObject

const val MESH_PORT = 43619
const val AD_PREFIX = "f25ad1a5-f24b-4939-"
const val MESH_SERVICE = "f25ad1a1-f24b-4939-b6f2-163c8c91fec0"
const val MESH_WRITE = "f25ad1a2-f24b-4939-b6f2-163c8c91fec0"
const val MESH_READ = "f25ad1a3-f24b-4939-b6f2-163c8c91fec0"
val peerPattern = Regex("[0-9a-f]{8}")
fun roomTag(pin: String) = MessageDigest.getInstance("SHA-256")
    .digest("pea5:$pin".toByteArray()).take(4).joinToString("") { "%02x".format(it) }
fun prefixFor(pin:String) = roomTag(pin).let { AD_PREFIX + it.take(4) + "-" + it.drop(4) }
fun advert(pin:String, id:String) = prefixFor(pin) + id
fun cost(rssi: Int) = ((-rssi-30)/6).coerceIn(1,9)
fun encoded(value:String) = Base64.getUrlEncoder().withoutPadding().encodeToString(value.toByteArray())
fun decoded(value:String) = String(Base64.getUrlDecoder().decode(value),Charsets.UTF_8)
fun mac(pin: String, value: String): String {
    val h = Mac.getInstance("HmacSHA256")
    h.init(SecretKeySpec(pin.toByteArray(), "HmacSHA256"))
    return Base64.getUrlEncoder().withoutPadding().encodeToString(h.doFinal(value.toByteArray()).copyOf(8))
}
fun same(a: String, b: String) = MessageDigest.isEqual(a.toByteArray(),b.toByteArray())

// Polling a characteristic must work even at the minimum BLE payload of 20 bytes.
// A leading + announces a continuation. A two-byte page request is never JSON.
fun pageOf(reply:String, page:Int):String {
    val start=page*19
    if(start !in reply.indices)return "X"
    return if(reply.length-start>20)"+"+reply.substring(start,start+19) else reply.substring(start)
}
data class MeshPacket(val id:String, val route:List<String>, val kind:String, val text:String,
                      val proof:String, val labels:List<String>) {
    fun ack(pin:String, status:String) = status + mac(pin,"$proof|$status")
    fun checked(pin:String, wire:String):Boolean =
        wire.length in 12..1024 && same(wire,ack(pin,wire.dropLast(11)))
    companion object {
        fun parse(raw:ByteArray,pin:String):MeshPacket {
            require(raw.size in 1..MAX_FRAME)
            val j=JSONObject(String(raw,Charsets.UTF_8))
            val id=j.getString("i")
            val r=j.getString("r")
            val kind=j.getString("k")
            val text=j.getString("t")
            val labels=j.getString("l")
            val proof=j.getString("s")
            require(id.matches(Regex("[a-f0-9]{16}")))
            require(same(mac(pin,"$id|$r|$kind|$labels|$text"),proof))
            val path=r.split('.')
            require(path.size in 2..9 && path.first()=="A" && path.distinct().size==path.size)
            require((kind=="probe" && r=="A.*") || path.drop(1).all { peerPattern.matches(it) })
            require(text.toByteArray().size<=240)
            require(when(kind){
                "probe"->text.isEmpty() || text.matches(Regex("[0-9a-f]{16}"))
                "collision"->text.isEmpty()
                "msg","sos"->text.isNotBlank()
                "pull"->text.isEmpty()
                else->false
            })
            val names=labels.split('.').map { decoded(it) }
            require(names.size==path.size && names.all { it.length in 1..48 && it.none(Char::isISOControl) })
            return MeshPacket(id,path,kind,text,proof,names)
        }
    }
}

class HopError(val reason: Char):Exception()
class MeshRouter(val id:String,private val pin:String,private val key:String,
                 private val status:()->String,
                 private val forward:(String,ByteArray,Int)->String,
                 private val log:(String)->Unit,
                 private val receive:(String,String,String)->Unit={_,_,_->}) {
    @Volatile var paused=false
    @Volatile var collision=false
    @Volatile var laptop="Laptop"
    @Volatile private var pending:Pair<String,String>?=null
    private val deliveryPath=ThreadLocal<String>()
    private val inbox=Inbox(pin,key) {
        receive(it.text,deliveryPath.get() ?: laptop,it.id.takeLast(6))
        log("Delivered  ·  "+it.id.takeLast(6))
    }
    @Synchronized fun queue(text:String):String {
        check(!paused && pending==null) { "Wait for the laptop to collect the current reply." }
        require(text.isNotBlank() && text.toByteArray().size<=240 && !text.startsWith("pae1.")) { "Use 1–240 bytes of sample text." }
        val mid=UUID.randomUUID().toString().replace("-","").take(16)
        val payload=if(key.isEmpty()) text else {
            val iv=ByteArray(12).also { SecureRandom().nextBytes(it) }
            val cipher=Cipher.getInstance("AES/GCM/NoPadding")
            val secret=key.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
            cipher.init(Cipher.ENCRYPT_MODE,SecretKeySpec(secret,"AES"),GCMParameterSpec(128,iv))
            cipher.updateAAD(mid.toByteArray())
            "pae1."+Base64.getEncoder().encodeToString(iv+cipher.doFinal(text.toByteArray()))
        }
        pending=mid to payload
        return mid
    }
    fun waiting()=pending!=null
    @Synchronized private fun report(ack:String):String {
        if(ack.isNotEmpty() && ack==pending?.first){
            pending=null
            log("Laptop received reply · "+ack.takeLast(6))
        }
        return "P|"+id+"|"+status()+"|"+(if(paused)"1" else "0")+"|"+pending?.first.orEmpty()
    }
    fun process(raw:ByteArray,via:String):String {
        val p=try { MeshPacket.parse(raw,pin) } catch (_:Exception){ return "X" }
        fun reply(s:String)=p.ack(pin,s)
        fun error(why:Char):String {
            val label=when(why){
                'P'->"Paused on this phone"
                'N'->"No recent Bluetooth beacon from the next phone"
                'C'->"Duplicate identity. Stop both sessions and reconnect."
                'K'->"Receiver key or message rejected"
                'A'->"Missing Nearby devices permission"
                'T'->"Timed out waiting for the next hop"
                'B'->"Bluetooth off"
                'G'->"Bluetooth service failed. Check the next phone."
                else->"No matching receipt"
            }
            log(label)
            return reply("F$id$why")
        }
        val pos=if(via=="Wi-Fi" && p.route.last()=="*")1 else p.route.indexOf(id)
        if(pos<1 || (via=="Wi-Fi" && pos!=1))return error('R')
        laptop=p.labels.first()
        if(pos==p.route.lastIndex && p.kind=="collision"){
            collision=true
            log("This name already exists. Leave the room and choose another name.")
            return reply("D")
        }
        if(pos==p.route.lastIndex && p.kind=="probe"){
            collision=false
            return reply(report(p.text))
        }
        if(paused)return error('P')
        if(pos==p.route.lastIndex){
            if(p.kind=="pull"){
                val q=pending?:return error('R')
                return reply("Q|"+q.first+"|"+encoded(q.second))
            }
            val path=p.labels.joinToString(" → ")
            deliveryPath.set(path)
            try {
                if(!inbox.accept(Packet(p.id,pin,"final",p.text)).startsWith("D"))return error('K')
            } finally { deliveryPath.remove() }
            log("$via  ·  $path  ·  receipt sent")
            return reply("D")
        }
        val next=p.route[pos+1]
        if(p.kind=="msg" || p.kind=="sos")log("$via from "+p.labels[pos-1]+"  →  Bluetooth to "+p.labels[pos+1])
        return try {
            val receipt=forward(next,raw,p.route.lastIndex-pos)
            if(!p.checked(pin,receipt))error('R')
            else {
                if(p.kind=="msg" || p.kind=="sos")log(if(receipt.startsWith("D")) "Confirmed by "+p.labels.last() else "Downstream delivery failed")
                receipt
            }
        } catch(e:HopError){error(e.reason)}
          catch(_:SecurityException){error('A')}
          catch(_:Exception){error('G')}
    }
}
