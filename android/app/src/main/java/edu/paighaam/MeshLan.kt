package edu.paighaam

import java.io.ByteArrayOutputStream
import java.net.*
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import kotlin.concurrent.thread

// UDP presence and TCP payloads share a port number. Only a registered
// private Wi-Fi address is used for the TCP listener.
class MeshLan(private val ip:String,private val id:String,private val pin:String,
              private val log:(String)->Unit,private val process:(ByteArray,String)->String){
    private val udp=DatagramSocket(null)
    private val tcp=ServerSocket()
    private val pool=Executors.newFixedThreadPool(3)
    private val slots=Semaphore(3)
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
                                val stream=it.getInputStream()
                                val data=ByteArrayOutputStream()
                                val until=System.nanoTime()+4000000000L
                                while(data.size()<MAX_FRAME && System.nanoTime()<until){
                                    val b=stream.read()
                                    if(b<0)break
                                    if(b==10){
                                        if(!closed)it.getOutputStream().write((process(data.toByteArray(),"Wi-Fi")+"\n").toByteArray())
                                        break
                                    }
                                    data.write(b)
                                }
                            }
                        }catch(_:Exception){}finally{slots.release()}
                    }
                }
            }catch(_:Exception){if(!closed)log("TCP stopped. Restart the session.")}
        }
        udp.reuseAddress=true
        udp.bind(if(ip=="127.0.0.1")InetSocketAddress(ip,MESH_PORT) else InetSocketAddress(MESH_PORT))
        thread(isDaemon=true){
            val pattern=Regex("PEA5\\|"+roomTag(pin)+"\\|[0-9a-f]{12}")
            try{
                while(!closed){
                    val p=DatagramPacket(ByteArray(96),96)
                    udp.receive(p)
                    val request=String(p.data,0,p.length)
                    if(!pattern.matches(request)||!allowed(p.address.hostAddress?:""))continue
                    val prefix="$request|$id|$ip"
                    val reply=(prefix+"|"+mac(pin,prefix)).toByteArray()
                    runCatching{udp.send(DatagramPacket(reply,reply.size,p.address,p.port))}
                }
            }catch(_:Exception){if(!closed)log("Wi-Fi discovery stopped. Restart the session.")}
        }
        log("Local Wi-Fi  ·  $ip")
    }
    fun stop(){closed=true;udp.close();runCatching{tcp.close()};pool.shutdownNow()}
}
