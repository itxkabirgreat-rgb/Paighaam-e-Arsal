package edu.paighaam

import java.io.ByteArrayOutputStream
import java.net.*
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import kotlin.concurrent.thread
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.UUID

// UDP presence and TCP payloads share a port number. Only a registered
// private Wi-Fi address is used for the TCP listener.
class MeshLan(private val ip:String,private val id:String,private val pin:String,
              private val log:(String)->Unit,private val process:(ByteArray,String)->String){
    private val udp=DatagramSocket(null)
    private val tcp=ServerSocket()
    private val pool=Executors.newFixedThreadPool(3)
    private val slots=Semaphore(3)
    private val neighbors=ConcurrentHashMap<String,Pair<String,Long>>()
    private val timer=Executors.newSingleThreadScheduledExecutor()
    @Volatile private var query=""
    @Volatile private var previous=""
    private fun now()=System.nanoTime()/1_000_000
    fun peerIds():Set<String>{
        val time=now()
        neighbors.entries.forEach{if(time-it.value.second>26000)neighbors.remove(it.key,it.value)}
        return neighbors.keys.toSet()
    }
    fun hop(peer:String,raw:ByteArray,hops:Int):String {
        val remote=neighbors[peer]?.first ?: throw HopError('N')
        check(!closed && allowed(remote))
        return sendLan(ip,remote,raw,hops)
    }
    @Volatile var onVoice:((String)->String)?=null
    fun voice(peer:String,text:String):String{
        val remote=neighbors[peer]?.first ?: throw HopError('N')
        check(!closed && allowed(remote))
        return voiceExchange(ip,remote,text)
    }
    fun discover(){
        if(closed || !privateIp(ip))return
        previous=query
        query="PEA5|"+roomTag(pin)+"|"+UUID.randomUUID().toString().replace("-","").take(12)
        val bytes=query.toByteArray()
        val address=InetAddress.getByName(ip)
        val local=NetworkInterface.getByInetAddress(address)?.interfaceAddresses
            ?.firstOrNull{it.address==address}?.broadcast
        for(host in listOfNotNull(local,InetAddress.getByName("255.255.255.255")).distinct()){
            if(!closed)runCatching{udp.send(DatagramPacket(bytes,bytes.size,host,MESH_PORT))}
        }
    }
    private fun response(data:String,source:String){
        val fields=data.split('|')
        if(fields.size!=6 || fields[4]!=source || !privateIp(source) || source==ip)return
        val request=fields.take(3).joinToString("|")
        if(request!=query && request!=previous)return
        val peer=fields[3]
        if(peer==id || !peerPattern.matches(peer))return
        if(!same(mac(pin,data.substringBeforeLast('|')),fields[5]))return
        if(neighbors.containsKey(peer)||neighbors.size<24)neighbors[peer]=source to now()
    }
    @Volatile private var closed=false
    // The Android activity only supplies a private Wi-Fi address. An isolated
    // loopback test binds both listeners to this host and accepts only itself.
    private fun allowed(address:String)=if(ip=="127.0.0.1")address==ip else privateIp(address)
    fun start(){
        require(allowed(ip))
        tcp.reuseAddress=true
        tcp.bind(InetSocketAddress(ip,MESH_PORT),5)
        thread(isDaemon=true){
            try {
                while(!closed){
                    val peer=tcp.accept()
                    if(!allowed(peer.inetAddress.hostAddress?:"")||!slots.tryAcquire()){peer.close();continue}
                    pool.execute{
                        try {
                            peer.use{
                                it.soTimeout=3500
                                val frame=readMeshLine(it.getInputStream().buffered())
                                if(!closed){
                                    val reply=if(frame.size>=3 && String(frame,0,3)==VOICE_PREFIX)
                                        onVoice?.invoke(String(frame,Charsets.UTF_8))?:"X"
                                    else process(frame,"Wi-Fi")
                                    it.getOutputStream().write((reply+"\n").toByteArray())
                                }
                            }
                        }catch(_:Exception){}finally{slots.release()}
                    }
                }
            }catch(_:Exception){if(!closed)log("TCP stopped. Restart the session.")}
        }
        udp.reuseAddress=true
        udp.broadcast=true
        udp.bind(if(ip=="127.0.0.1")InetSocketAddress(ip,MESH_PORT) else InetSocketAddress(MESH_PORT))
        thread(isDaemon=true){
            val pattern=Regex("PEA5\\|"+roomTag(pin)+"\\|[0-9a-f]{12}")
            try{
                while(!closed){
                    val p=DatagramPacket(ByteArray(96),96)
                    udp.receive(p)
                    val request=String(p.data,0,p.length)
                    val source=p.address.hostAddress?:continue
                    if(!allowed(source) || (ip!="127.0.0.1" && source==ip))continue
                    if(!pattern.matches(request)){
                        if(p.port==MESH_PORT)response(request,source)
                        continue
                    }
                    val prefix="$request|$id|$ip"
                    val reply=(prefix+"|"+mac(pin,prefix)).toByteArray()
                    runCatching{udp.send(DatagramPacket(reply,reply.size,p.address,p.port))}
                }
            }catch(_:Exception){if(!closed)log("Wi-Fi discovery stopped. Restart the session.")}
        }
        if(privateIp(ip))timer.scheduleWithFixedDelay({runCatching{discover()};Unit},0,7,TimeUnit.SECONDS)
        log("Local Wi-Fi  ·  $ip")
    }
    fun stop(){closed=true;timer.shutdownNow();neighbors.clear();udp.close();runCatching{tcp.close()};pool.shutdownNow()}
}

// A relay and a direct sender use the same one-line protocol and receipt limit.
fun sendLan(source:String,target:String,raw:ByteArray,hops:Int):String {
    require((privateIp(source)&&privateIp(target))||(source=="127.0.0.1"&&target==source))
    require(hops in 1..8 && raw.size in 1..MAX_FRAME)
    return Socket().use { s ->
        s.bind(InetSocketAddress(source,0))
        s.connect(InetSocketAddress(target,MESH_PORT),2600)
        s.soTimeout=14000*hops+2500
        val out=s.getOutputStream()
        out.write(raw)
        if(raw.last()!=10.toByte())out.write(10)
        val input=s.getInputStream().buffered()
        val line=ByteArrayOutputStream()
        while(line.size()<=1024){
            val b=input.read()
            if(b==10)return@use line.toString("US-ASCII")
            require(b in 32..126)
            line.write(b)
        }
        error("Invalid response length")
    }
}
