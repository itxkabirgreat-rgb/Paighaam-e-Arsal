package edu.paighaam

import android.app.*
import android.bluetooth.BluetoothManager
import android.content.Intent
import android.net.*
import android.net.wifi.WifiManager
import android.os.*
import java.net.Inet4Address
import java.text.SimpleDateFormat
import java.util.*
import java.util.concurrent.*
import java.util.concurrent.atomic.AtomicBoolean

data class ChatLine(val title:String,val body:String,val own:Boolean,val time:String)
data class Device(val id:String,val name:String,val links:List<String>)

// A user-started session owns the radios and inbox, independent of the visible screen.
// No room code, key, message body or destination is written to the notification.
class RoomService:Service(){
    companion object {
        @Volatile var active:RoomService?=null
            private set
        @Volatile var errorMessage=""
        const val END="edu.paighaam.LEAVE"
    }
    lateinit var router:MeshRouter
        private set
    lateinit var name:String
        private set
    lateinit var pin:String
        private set
    lateinit var me:String
        private set
    var mode=0
        private set
    @Volatile private var ble:MeshRadio?=null
    @Volatile private var lan:MeshLan?=null
    @Volatile var ip=""
        private set
    @Volatile var radioState="Starting…"
        private set
    @Volatile var wifiState="Searching…"
        private set
    @Volatile private var closed=false
    private var multicast:WifiManager.MulticastLock?=null
    private var nextBLE=0L
    private var nextWifi=0L
    private var wifiWas=""
    private val names=ConcurrentHashMap<String,String>()
    private val nameTimes=ConcurrentHashMap<String,Long>()
    private val attempts=ConcurrentHashMap<String,Long>()
    private val maintenance=Executors.newSingleThreadScheduledExecutor()
    private val lookup=Executors.newSingleThreadExecutor()
    private val sender=Executors.newSingleThreadExecutor()
    private val looking=AtomicBoolean()
    val sending=AtomicBoolean()
    private val logRows=ArrayList<String>()
    private val lines=ArrayList<ChatLine>()
    @Volatile var version=0L
        private set
    private fun time()=SimpleDateFormat("HH:mm:ss",Locale.getDefault()).format(Date())
    @Synchronized fun log(s:String){
        if(closed)return
        logRows.add(0,time()+"   "+s)
        if(logRows.size>60)logRows.removeAt(logRows.lastIndex)
    }
    @Synchronized fun history()=lines.toList()
    @Synchronized fun events()=logRows.joinToString("\n\n")
    @Synchronized fun message(title:String,text:String,own:Boolean){
        if(closed)return
        lines.add(ChatLine(title,text,own,time()))
        if(lines.size>60)lines.removeAt(0)
        version++
        if(!own)runCatching{notifyRoom("New message in your room")}
    }
    override fun onBind(intent:Intent?)=null
    private fun notification(status:String):Notification{
        val open=PendingIntent.getActivity(this,0,Intent(this,MeshActivity::class.java),PendingIntent.FLAG_IMMUTABLE)
        val leave=PendingIntent.getService(this,1,Intent(this,RoomService::class.java).setAction(END),PendingIntent.FLAG_IMMUTABLE)
        val icon=resources.getIdentifier("signal","drawable",packageName)
        return Notification.Builder(this,"room").setContentTitle("Paighaam-e-Arsal")
            .setContentText(status).setSmallIcon(icon).setContentIntent(open)
            .setOnlyAlertOnce(true).setOngoing(true).setVisibility(Notification.VISIBILITY_PRIVATE)
            .addAction(Notification.Action.Builder(null as android.graphics.drawable.Icon?,"Leave room",leave).build()).build()
    }
    private fun notifyRoom(text:String){
        getSystemService(NotificationManager::class.java).notify(61,notification(text))
    }
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
        if(intent==null || intent.action==END){
            finishRoom()
            return START_NOT_STICKY
        }
        if(active===this)return START_NOT_STICKY
        try {
            errorMessage=""
            val manager=getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel("room","Active room",NotificationManager.IMPORTANCE_LOW))
            startForeground(61,notification("Room active · Tap to open messages"))
            name=intent.getStringExtra("name").orEmpty()
            me=intent.getStringExtra("me").orEmpty()
            pin=intent.getStringExtra("pin").orEmpty()
            val key=intent.getStringExtra("key").orEmpty()
            mode=intent.getIntExtra("mode",0)
            require(name.isNotBlank() && peerPattern.matches(me) && pin.matches(Regex("[0-9]{8}")))
            router=MeshRouter(me,pin,key,::status,
                {to,data,hops->ble?.hop(to,data,hops)?:throw HopError('B')},
                {entry->
                    log(entry)
                    if(entry.startsWith("Laptop received reply"))message("Receipt",entry,true)
                },{text,path,ref->message("$path  ·  $ref",text,false)})
            router.localName=name
            router.wifiForward={to,data,hops->lan?.hop(to,data,hops)?:throw HopError('N')}
            router.sawPeer={id,title->
                if(id!=me && (names.size<96 || id in names.keys)){
                    names[id]=title
                    nameTimes[id]=SystemClock.elapsedRealtime()
                }
            }
            active=this
            log("Room open. A matching code lets devices discover one another.")
            maintenance.scheduleWithFixedDelay({
                if(!closed)try{tick()}catch(e:Exception){log(e.message?:"Waiting for radio access")}
            },0,2500,TimeUnit.MILLISECONDS)
        }catch(e:Exception){
            errorMessage=e.message?:"Could not start the room"
            finishRoom()
        }
        return START_NOT_STICKY
    }
    private fun status():String{
        val battery=getSystemService(BatteryManager::class.java)
            .getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).takeIf{it in 0..100}?:101
        val r=ble
        val flags=(if(ip.isEmpty())0 else 1)+(if(r?.isOn()==true)0 else 2)+
            (if(!r?.scanIssue.isNullOrEmpty())4 else 0)+(if(mode==2)8 else 0)
        val nearby=listOfNotNull(r?.weights(),lan?.peerIds()?.sorted()?.joinToString(","){it+"w"})
            .filter{it.isNotEmpty()}.joinToString(",")
        return listOf(battery.toString(),flags.toString(),encoded(name),nearby).joinToString("|")
    }
    @Suppress("DEPRECATION")
    private fun wifiAddress():String{
        val cm=getSystemService(ConnectivityManager::class.java)
        for(net in cm.allNetworks){
            if(cm.getNetworkCapabilities(net)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)!=true)continue
            for(link in cm.getLinkProperties(net)?.linkAddresses.orEmpty()){
                val address=link.address
                if(address is Inet4Address && privateIp(address.hostAddress.orEmpty()))return address.hostAddress.orEmpty()
            }
        }
        return ""
    }
    private fun closeLan(){
        lan?.stop();lan=null;ip=""
        runCatching{multicast?.release()};multicast=null
    }
    @Synchronized private fun tick(){
        if(closed)return
        val now=SystemClock.elapsedRealtime()
        val address=if(mode==1)"" else runCatching{wifiAddress()}.getOrDefault("")
        if(address!=wifiWas){
            closeLan();nextWifi=0;wifiWas=address
            if(address.isEmpty() && mode!=1)log("Wi-Fi disconnected. Waiting for a local address.")
        }
        if(address.isNotEmpty() && lan==null && now>=nextWifi){
            nextWifi=now+10000
            try{
                val server=MeshLan(address,me,pin,::log,router::process)
                lan=server
                server.start()
                ip=address
                runCatching{
                    val wm=applicationContext.getSystemService(WifiManager::class.java)
                    multicast=wm.createMulticastLock("paighaam:room").apply{setReferenceCounted(false);acquire()}
                }
            }catch(e:Exception){closeLan();log("Wi-Fi listener unavailable. Retrying in 10 s.")}
        }
        wifiState=when{mode==1->"Off for this room";ip!=""->ip;address==""->"Waiting for Wi-Fi";else->"Retrying listener"}
        val enabled=mode!=2 && runCatching{getSystemService(BluetoothManager::class.java)?.adapter?.isEnabled==true}.getOrDefault(false)
        val current=ble
        if(current!=null && (!enabled || (current.scanIssue!="" && now>=nextBLE))){
            current.stop();ble=null
            if(!enabled){log("Bluetooth switched off. Will retry when enabled.");nextBLE=0}
        }
        if(enabled && ble==null && now>=nextBLE){
            nextBLE=now+35000
            try{
                val r=MeshRadio(this,me,pin,::log,router::process)
                ble=r;r.start()
            }catch(e:Exception){ble?.stop();ble=null;log(e.message?:"Bluetooth startup failed")}
        }
        val r=ble
        radioState=when{
            mode==2->"Off for this room"
            !enabled->"Off or permission missing"
            r==null->"Waiting to retry"
            r.scanIssue.isNotEmpty()->"Retrying · "+r.scanIssue
            !r.ready->"Starting Bluetooth"
            else->"Listening"
        }
        // Avoid simultaneous name queries from both ends, and keep the radio free for sends.
        nameTimes.entries.filter{now-it.value>300000}.forEach{
            if(nameTimes.remove(it.key,it.value))names.remove(it.key)
        }
        if(!looking.get() && !sending.get() && !router.paused && !router.collision){
            val next=devices().firstOrNull{
                val due=attempts.getOrPut(it.id){if(me<it.id)0L else now+6000}
                now>=due && (nameTimes[it.id]?.let{stamp->now-stamp>120000}?:true)
            }
            if(next!=null && looking.compareAndSet(false,true)){
                attempts[next.id]=now+30000
                lookup.execute{
                    try { transmit(next,null,next.links) }
                    catch(_:Exception){log("Waiting for name · "+next.id.takeLast(4))}
                    finally {looking.set(false)}
                }
            }
        }
    }
    fun devices():List<Device>{
        val wifi=lan?.peerIds().orEmpty()
        val bt=ble?.peerIds().orEmpty()
        return (wifi+bt).filter{it!=me}.sorted().take(24).map{id->
            val title=names[id]?:"Phone · "+id.takeLast(4)
            Device(id,title,listOfNotNull(if(id in wifi)"Wi-Fi" else null,if(id in bt)"Bluetooth" else null))
        }
    }
    fun refresh(){
        if(!closed)maintenance.execute{
            attempts.clear();nameTimes.clear()
            runCatching{lan?.discover()}
            log("Looking for devices in this room")
        }
    }
    private fun transmit(target:Device,body:String?,via:List<String>):Pair<String,String>{
        return router.direct(target.id,target.name,body,via){kind,data->
            check(!closed)
            if(kind=="Wi-Fi")lan?.hop(target.id,data,1)?:throw HopError('N')
            else ble?.hop(target.id,data,1)?:throw HopError('B')
        }
    }
    fun send(id:String,body:String,via:String){
        check(!closed && body.isNotBlank()){"Write a message first."}
        check(!router.paused && !router.collision){"Resume or rename this phone first."}
        if(id=="A"){
            val ref=router.queue(body)
            message("For "+router.laptop+" · queued · "+ref.takeLast(6),body,true)
            return
        }
        val target=devices().find{it.id==id}?:error("This phone is no longer nearby. Refresh the list.")
        check(!target.name.equals(name,true)){"This phone has the same name. Rename one phone first."}
        check(devices().count{it.name.equals(target.name,true)}<=1){"Duplicate name. Rename one phone before sending."}
        val links=target.links.filter{via=="Automatic"||it==via}
        check(links.isNotEmpty()){"This link is unavailable. Check both phones or choose Automatic."}
        check(sending.compareAndSet(false,true)){"A send is in progress."}
        sender.execute{
            try{
                val (link,ref)=transmit(target,body,links)
                message("Delivered to "+target.name+" · "+link+" · "+ref.takeLast(6),body,true)
                log("Receipt from "+target.name+" over "+link)
            }catch(e:Exception){
                message("Unconfirmed · "+target.name,body,true)
                message("Delivery issue",e.message?:"No receipt",false)
            }finally{sending.set(false)}
        }
    }
    fun finishRoom(){
        closeRoom()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }
    @Synchronized private fun closeRoom(){
        if(closed)return
        closed=true
        if(active===this)active=null
        maintenance.shutdownNow();sender.shutdownNow();lookup.shutdownNow()
        closeLan();ble?.stop();ble=null
    }
    override fun onDestroy(){closeRoom();super.onDestroy()}
}
