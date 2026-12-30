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
                      val proof:String, val labels:List<String>, val radios:String="",val desk:String="") {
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
            val radios=j.optString("h","")
            val material=if(radios.isEmpty())"$id|$r|$kind|$labels|$text"
                else "links|$radios|$id|$r|$kind|$labels|$text"
            val desk=j.optString("d","")
            if(desk.isNotEmpty())require(peerPattern.matches(desk) && r.startsWith("A.") && radios.isNotEmpty())
            require(same(mac(pin,if(desk.isEmpty())material else "desk|$desk|$material"),proof))
            val path=r.split('.')
            require(path.size in 2..9 && path.distinct().size==path.size)
            val direct=kind=="hello" || kind=="peer" || kind=="directory"
            if(direct)require(peerPattern.matches(path.first()) && (kind!="hello" || path.size==2) && (path.size==2 || radios.isNotEmpty()))
            else require(path.first()=="A")
            require(radios.isEmpty() || radios.length==path.size-1 && radios.all{it=='b'||it=='w'})
            require((kind=="probe" && r=="A.*") || path.drop(1).all { peerPattern.matches(it) })
            require(text.toByteArray().size<=240)
            require(when(kind){
                "probe"->text.isEmpty() || text.matches(Regex("[0-9a-f]{16}"))
                "collision"->text.isEmpty()
                "msg","sos","peer"->text.isNotBlank()
                "pull","hello","directory"->text.isEmpty()
                else->false
            })
            val names=labels.split('.').map { decoded(it) }
            require(names.size==path.size && names.all { it.length in 1..48 && it.none(Char::isISOControl) })
            return MeshPacket(id,path,kind,text,proof,names,radios,desk)
        }
    }
}

class HopError(val reason: Char):Exception()
class MeshRouter(val id:String,private val pin:String,private val key:String,
                 private val status:()->String,
                 private val forward:(String,ByteArray,Int)->String,
                 private val log:(String)->Unit,
                 private val receive:(String,String,String)->Unit={_,_,_->}) {
    @Volatile var localName="Phone"
    @Volatile var lastLaptop=0L
    @Volatile var viaLaptop=""
    var wifiForward:((String,ByteArray,Int)->String)?=null
    var sawPeer:(String,String)->Unit={_,_->}
    @Volatile var paused=false
    @Volatile var collision=false
    @Volatile var laptop="Laptop"
    @Volatile private var pending:Pair<String,String>?=null
    var seenDesktop:(MeshPacket)->Unit={}
    var pickup:(String)->Draft?={null}
    var confirmPickup:(String,String,String)->Unit={_,_,_->}
    private val collected=java.util.concurrent.ConcurrentHashMap<String,String>()
    private fun transport(p:MeshPacket,via:String,reverse:Boolean=false):String{
        val list=if(p.radios.isEmpty())listOf(via)+List(p.route.size-2){"Bluetooth"}
                 else p.radios.map{if(it=='w')"Wi-Fi" else "Bluetooth"}
        return (if(reverse)list.reversed() else list).joinToString(" → ")
    }
    var onAck:(String)->Unit={}
    var saveReceived:(String,String,String)->Boolean={_,_,_->true}
    private val deliveryText=ThreadLocal<String>()
    private val deliveryPath=ThreadLocal<String>()
    private val inbox=Inbox(pin,key) {
        val path=deliveryPath.get() ?: laptop
        if(saveReceived(it.id,deliveryText.get()?:it.text,path))receive(it.text,path,it.id.takeLast(6))
        log("Delivered  ·  "+it.id.takeLast(6))
    }
    @Synchronized fun queue(text:String):String {
        check(!paused && pending==null) { "Wait for the laptop to collect the current reply." }
        require(text.isNotBlank() && text.toByteArray().size<=240 && !text.startsWith("pae1.")) { "Use 1–240 bytes of sample text." }
        val mid=UUID.randomUUID().toString().replace("-","").take(16)
        val payload=protect(mid,text)
        pending=mid to payload
        return mid
    }
    fun protect(mid:String,text:String):String {
        return if(key.isEmpty()) text else {
            val iv=ByteArray(12).also { SecureRandom().nextBytes(it) }
            val cipher=Cipher.getInstance("AES/GCM/NoPadding")
            val secret=key.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
            cipher.init(Cipher.ENCRYPT_MODE,SecretKeySpec(secret,"AES"),GCMParameterSpec(128,iv))
            cipher.updateAAD(mid.toByteArray())
            "pae1."+Base64.getEncoder().encodeToString(iv+cipher.doFinal(text.toByteArray()))
        }
    }
    // Direct phone traffic has its own packet kinds and never impersonates a laptop.
    // An Automatic retry reuses the identical ciphertext and ID on the other link.
    fun direct(target:String,recipient:String,body:String?,transports:List<String>,
               exchange:(String,ByteArray)->String):Pair<String,String>{
        check(!paused && !collision){"Resume or rename this phone first."}
        require(peerPattern.matches(target) && target!=id)
        require(transports.isNotEmpty()){"No matching link. Refresh nearby devices."}
        val mid=UUID.randomUUID().toString().replace("-","").take(16)
        val kind=if(body==null)"hello" else "peer"
        val text=if(body==null)"" else {
            require(body.isNotBlank() && !body.startsWith("pae1.") && body.toByteArray().size<=240){"Use 1–240 bytes of text."}
            protect(mid,body).also{require(it.toByteArray().size<=240){"Use up to 146 bytes for encrypted text."}}
        }
        val r="$id.$target"
        val labels=encoded(localName)+"."+encoded(recipient)
        val proof=mac(pin,"$mid|$r|$kind|$labels|$text")
        val bytes=JSONObject().put("i",mid).put("r",r).put("k",kind).put("l",labels)
            .put("t",text).put("s",proof).toString().toByteArray()
        val packet=MeshPacket.parse(bytes,pin)
        var reason="No receipt"
        for(via in transports){
            val result=try { exchange(via,bytes) }catch(e:Exception){
                reason=when((e as? HopError)?.reason){
                    'N'->"No recent Bluetooth signal"
                    'C'->"Duplicate Bluetooth identity"
                    'T'->"Bluetooth timed out"
                    'B'->"Bluetooth unavailable"
                    else->"$via did not respond"
                }
                continue
            }
            if(!packet.checked(pin,result)){reason="No matching receipt from $recipient";continue}
            val ack=result.dropLast(11)
            if(body==null && ack.startsWith("H|")){
                val name=decoded(ack.substring(2))
                require(name.isNotBlank() && name.length<=24 && name.none(Char::isISOControl))
                sawPeer(target,name)
                return via to name
            }
            if(ack=="D" && body!=null)return via to mid
            when(ack){
                "F$target"+"K"->error("Receiver rejected the message. Check the shared text key.")
                "F$target"+"P"->error("The other phone is paused.")
                "F$target"+"C"->error("Resolve the duplicate device name first.")
            }
            reason="Message unconfirmed"
        }
        error("$reason. Check the other phone before retrying.")
    }
    fun waiting()=pending!=null
    @Synchronized fun offerLaptop(id:String,wire:String){
        if(pending==null)pending=id to wire
    }
    @Synchronized fun cancelLaptop(id:String){if(pending?.first==id)pending=null}
    fun acceptWire(mid:String,text:String,path:String):Boolean{
        if(paused || collision)return false
        deliveryPath.set(path);deliveryText.set(text)
        try{return inbox.accept(Packet(mid,pin,"final",text)).startsWith("D")}
        finally{deliveryPath.remove();deliveryText.remove()}
    }
    @Synchronized private fun report(ack:String):String {
        if(ack.isNotEmpty() && ack==pending?.first){
            onAck(ack)
            pending=null
            log("Laptop received reply · "+ack.takeLast(6))
        }
        return "P|"+id+"|"+status()+"|"+(if(paused)"1" else "0")+"|"+pending?.first.orEmpty()
    }
    private fun desktopReport(p:MeshPacket):String {
        val computer=p.desk
        if(p.text.isNotEmpty()){
            val key=computer+"|"+p.text
            confirmPickup(computer,p.text,collected[key]?:("$localName → "+p.labels.first()+" · Local laptop pickup"))
            collected.remove(key)
        }
        val d=pickup(computer)
        val request=when(d?.via){"Bluetooth"->"~b";"Wi-Fi"->"~w";else->""}
        return "P|"+id+"|"+status()+"|"+(if(paused)"1" else "0")+"|"+(d?.mid?:"")+request+"|"+reading()
    }
    var reading:()->String={"-"}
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
        if(pos<1 || (pos>1 && via=="Wi-Fi" && p.radios.getOrNull(pos-1)!='w'))return error('R')
        if(p.radios.isNotEmpty() && p.radios[pos-1]!=(if(via=="Wi-Fi")'w' else 'b'))return error('R')
        val direct=p.kind=="hello" || p.kind=="peer" || p.kind=="directory"
        if(direct){
            sawPeer(p.route[pos-1],p.labels[pos-1])
            if(p.kind=="hello")return reply("H|"+encoded(localName))
            if(collision)return error('C')
            if(p.kind=="directory" && pos==p.route.lastIndex){
                val fields=status().split('|')
                val level=reading()
                return reply("N|"+encoded(localName)+"|"+fields[0]+"|"+fields[3]+"|"+(if(paused)"1" else "0")+
                    (if(level=="-")"" else "|"+level))
            }
        }else{
            if(p.desk.isNotEmpty() && pos==p.route.lastIndex && p.route.last()!="*")seenDesktop(p)
            laptop=p.labels.first()
            lastLaptop=System.currentTimeMillis()
            viaLaptop=if(pos==1)via else "Via "+p.labels[pos-1]
        }
        if(pos==p.route.lastIndex && p.kind=="collision"){
            collision=true
            log("This name already exists. Leave the room and choose another name.")
            return reply("D")
        }
        if(pos==p.route.lastIndex && p.kind=="probe"){
            collision=false
            return reply(if(p.desk.isEmpty())report(p.text) else desktopReport(p))
        }
        if(paused)return error('P')
        if(pos==p.route.lastIndex){
            if(p.kind=="pull"){
                if(p.desk.isNotEmpty()){
                    val d=pickup(p.desk)?:return error('R')
                    if(d.via=="Bluetooth" && 'w' in p.radios || d.via=="Wi-Fi" && 'b' in p.radios)return error('R')
                    if(collected.size>=80)collected.clear()
                    collected[p.desk+"|"+d.mid]=(p.labels.dropLast(1)+localName).reversed().joinToString(" → ")+" · "+transport(p,via,true)
                    return reply("Q|"+d.mid+"|"+encoded(d.wire))
                }
                val q=pending?:return error('R')
                return reply("Q|"+q.first+"|"+encoded(q.second))
            }
            val path=(if(direct)p.labels.dropLast(1)+localName else p.labels).joinToString(" → ")+" · "+transport(p,via)
            if(!acceptWire(p.id,p.text,path))return error('K')
            log("$via  ·  $path  ·  receipt sent")
            return reply("D")
        }
        val next=p.route[pos+1]
        val overWifi=p.radios.getOrNull(pos)=='w'
        val transport=if(overWifi)"Wi-Fi" else "Bluetooth"
        if(p.kind in listOf("msg","sos","peer"))log("$via from "+p.labels[pos-1]+"  →  $transport to "+p.labels[pos+1])
        return try {
            val send=if(overWifi)wifiForward?:throw HopError('N') else forward
            val receipt=send(next,raw,p.route.lastIndex-pos)
            if(!p.checked(pin,receipt))error('R')
            else {
                if(p.kind in listOf("msg","sos","peer"))log(if(receipt.startsWith("D")) "Confirmed by "+p.labels.last() else "Downstream delivery failed")
                receipt
            }
        } catch(e:HopError){error(e.reason)}
          catch(_:SecurityException){error('A')}
          catch(_:Exception){error('G')}
    }
}
