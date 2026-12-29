package edu.paighaam

import java.security.MessageDigest
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import org.json.JSONObject

const val MESH_PORT = 43619
const val IDS = "BCDE"
const val AD_PREFIX = "f25ad1a0-f24b-4939-b6f2-"
const val MESH_SERVICE = "f25ad1a1-f24b-4939-b6f2-163c8c91fec0"
const val MESH_WRITE = "f25ad1a2-f24b-4939-b6f2-163c8c91fec0"
const val MESH_READ = "f25ad1a3-f24b-4939-b6f2-163c8c91fec0"
fun roomTag(pin: String) = MessageDigest.getInstance("SHA-256")
    .digest("pea3:$pin".toByteArray()).take(4).joinToString("") { "%02x".format(it) }
fun advert(pin: String, id: Char, battery: Int) =
    AD_PREFIX + roomTag(pin) + id.lowercaseChar() + (if (battery in 0..100) battery else 101).toString().padStart(3,'0')
fun cost(rssi: Int): Int = ((-rssi-30)/6).coerceIn(1,9)
fun mac(pin: String, value: String): String {
    val h = Mac.getInstance("HmacSHA256")
    h.init(SecretKeySpec(pin.toByteArray(), "HmacSHA256"))
    return Base64.getUrlEncoder().withoutPadding().encodeToString(h.doFinal(value.toByteArray()).copyOf(8))
}
fun same(a: String, b: String) = MessageDigest.isEqual(a.toByteArray(),b.toByteArray())

// Each phone consumes its position on an explicit loop-free path. The original
// packet is forwarded unchanged. Only the final receiver issues a D receipt.
data class MeshPacket(val id:String, val route:String, val kind:String, val text:String, val proof:String) {
    val signed get() = "$id|$route|$kind|$text"
    fun ack(pin:String, status:String) = status + mac(pin,"$proof|$status")
    fun checked(pin:String, wire:String):Boolean =
        wire.length in 12..20 && same(wire,ack(pin,wire.dropLast(11)))
    companion object {
        fun parse(raw:ByteArray,pin:String):MeshPacket {
            require(raw.size in 1..MAX_FRAME)
            val j=JSONObject(String(raw,Charsets.UTF_8))
            val p=MeshPacket(j.getString("i"),j.getString("r"),j.getString("k"),j.getString("t"),j.getString("s"))
            require(p.id.matches(Regex("[a-f0-9]{16}")))
            require(p.route.matches(Regex("A[B-E]{1,4}")) && p.route.toSet().size==p.route.length)
            require(p.kind in listOf("probe","msg","sos") && p.text.toByteArray().size<=240)
            require(if(p.kind=="probe") p.text.isEmpty() else p.text.isNotBlank())
            require(same(mac(pin,p.signed),p.proof))
            return p
        }
    }
}

class HopError(val reason: Char):Exception()
class MeshRouter(val id:Char,private val pin:String,key:String,
                 private val status:()->String,
                 private val forward:(Char,ByteArray,Int)->String,
                 private val log:(String)->Unit) {
    @Volatile var paused=false
    private val inbox=Inbox(pin,key) { log("Delivered  ·  "+it.text+"  /  "+it.id.takeLast(6)) }
    fun process(raw:ByteArray,via:String):String {
        val p=try { MeshPacket.parse(raw,pin) } catch (_:Exception){ return "X" }
        fun reply(s:String)=p.ack(pin,s)
        fun error(why:Char):String {
            val label=when(why){
                'P'->"Manually paused"
                'N'->"Next phone has no recent Bluetooth beacon"
                'C'->"Two phones have the same letter"
                'K'->"Receiver key or message format rejected"
                'A'->"Bluetooth permission missing"
                'T'->"Timed out waiting for the next hop"
                'B'->"Bluetooth is off"
                'G'->"Bluetooth link or GATT service unavailable"
                else->"No matching receipt"
            }
            log("Stopped at $id  ·  $label")
            return reply("F$id$why")
        }
        val pos=p.route.indexOf(id)
        if(pos<1 || (via=="Wi-Fi" && pos!=1))return error('R')
        if(pos==p.route.lastIndex && p.kind=="probe")return reply("P"+status()+(if(paused)"1" else "0"))
        if(paused)return error('P')
        if(pos==p.route.lastIndex){
            val packet=Packet(p.id,pin,"final",p.text)
            if(!inbox.accept(packet).startsWith("D"))return error('K')
            if(p.kind!="probe")log("$via  ·  "+p.route.toList().joinToString(" → ")+"  ·  receipt sent")
            return reply("D")
        }
        val next=p.route[pos+1]
        if(p.kind!="probe")log("$via from "+p.route[pos-1]+"  →  Bluetooth to $next")
        return try {
            val receipt=forward(next,raw,p.route.lastIndex-pos)
            if(!p.checked(pin,receipt))error('R')
            else {
                if(p.kind!="probe") log(if(receipt.startsWith("D")) "Confirmed by "+p.route.last() else "Failed downstream  ·  "+receipt.take(3))
                receipt
            }
        } catch(e:HopError){error(e.reason)}
          catch(_:SecurityException){error('A')}
          catch(_:Exception){error('G')}
    }
}
