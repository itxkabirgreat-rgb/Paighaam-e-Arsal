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
    private lateinit var graph:PhoneGraph
    private lateinit var routes:PhoneRoutes
    lateinit var mail:Mailbox
        private set
    private var online:Online?=null
    private var textKey=""
    private val cloud=Executors.newSingleThreadScheduledExecutor()
    private val failedLocal=ConcurrentHashMap.newKeySet<String>()
    private val retry=ConcurrentHashMap<String,Long>()
    private val remembered=ConcurrentHashMap<String,String>()
    @Volatile private var internetPeers:Map<String,String> = emptyMap()
    @Volatile private var lastOnline=0L
    @Volatile var internetState="Off"
        private set
    @Volatile var outboxState=""
        private set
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
            textKey=key
            mode=intent.getIntExtra("mode",0)
            require(name.isNotBlank() && peerPattern.matches(me) && pin.matches(Regex("[0-9]{8}")))
            router=MeshRouter(me,pin,key,::status,
                {to,data,hops->ble?.hop(to,data,hops)?:throw HopError('B')},
                {entry->
                    log(entry)
                    if(entry.startsWith("Laptop received reply")){outboxState=entry;message("Receipt",entry,true)}
                },{text,path,ref->message("$path  ·  $ref",text,false)})
            val storage=getSharedPreferences("outbox",MODE_PRIVATE)
            val scope=namespace(pin,key)
            mail=Mailbox(storage.getString(scope,"{}")?:"{}"){v->
                !closed && storage.edit().putString(scope,v).commit()
            }
            router.localName=name
            router.saveReceived=mail::accept
            router.onAck={ref->mail.remove(ref,"A");Unit}
            graph=PhoneGraph(me)
            routes=PhoneRoutes(pin,me,name,::peerName){to,wifi,bytes,hops->
                check(!closed)
                if(wifi)lan?.hop(to,bytes,hops)?:throw HopError('N')
                else ble?.hop(to,bytes,hops)?:throw HopError('B')
            }
            for(d in mail.queued())if(d.to!="A")remembered[d.to]=d.name
            for(old in mail.history()){
                val id=old.getString("mid")
                val text=readWire(id,old.getString("wire"),pin,key)
                lines.add(ChatLine(old.getString("path"),text,false,
                    SimpleDateFormat("HH:mm:ss",Locale.getDefault()).format(Date(old.getLong("at")))))
            }
            if(intent.getBooleanExtra("internet",false)){
                online=Online(pin,key,me,name)
                internetState="Connecting…"
            }
            router.wifiForward={to,data,hops->lan?.hop(to,data,hops)?:throw HopError('N')}
            router.sawPeer={id,title->
                if(id!=me && (names.size<96 || id in names.keys)){
                    names[id]=title
                    nameTimes[id]=SystemClock.elapsedRealtime()
                }
            }
            active=this
            if(online!=null)cloud.scheduleWithFixedDelay({runCatching{syncOnline()}},0,6,TimeUnit.SECONDS)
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
    private fun readWire(id:String,wire:String,pin:String,key:String):String{
        var body="Protected message"
        runCatching{Inbox(pin,key){body=it.text}.accept(Packet(id,pin,"final",wire))}
        return body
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
    private val radioLock=Any()
    private fun tick():Unit=synchronized(radioLock){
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
        graph.record(me,status().substringAfterLast('|'))
        if(router.paused || router.collision)return
        val available=graph.routes()
        // One status query at a time. Learned neighbor rows can extend beyond radio range.
        if(!looking.get() && !sending.get()){
            val next=available.minByOrNull{path->
                val id=path.nodes.last()
                attempts.getOrPut(id){if(me<id)0L else now+4000}
            }
            if(next!=null && now>=(attempts[next.nodes.last()]?:0L) && looking.compareAndSet(false,true)){
                val id=next.nodes.last()
                attempts[id]=now+12000
                lookup.execute{
                    try {
                        val report=routes.query(next)
                        graph.record(id,report.weights,report.battery,report.paused)
                        names[id]=report.name
                        attempts[id]=SystemClock.elapsedRealtime()+23000
                    }catch(_:Exception){log("No device report from "+peerName(id)+". Retrying.")}
                    finally{looking.set(false)}
                }
            }
        }
        drain()
    }
    private fun peerName(id:String)=names[id]?:internetPeers[id]?:remembered[id]?:"Phone · "+id.takeLast(4)
    fun devices():List<Device>{
        val local=graph.routes().associateBy{it.nodes.last()}
        val wifi=lan?.peerIds().orEmpty()
        val bt=ble?.peerIds().orEmpty()
        return (local.keys+internetPeers.keys).filter{it!=me}.sorted().take(24).map{id->
            val path=local[id]
            val links=mutableListOf<String>()
            if(id in wifi)links.add("Wi-Fi")
            if(id in bt)links.add("Bluetooth")
            if(path!=null && path.nodes.size>2)links.add("Via "+peerName(path.nodes[1]))
            if(id in internetPeers)links.add("Internet")
            val title=peerName(id)
            remembered[id]=title
            Device(id,title,links)
        }
    }
    fun reachable(id:String,via:String):Boolean{
        if((via=="Internet" || via=="Automatic") && id in internetPeers)return true
        return via!="Internet" && graph.routes(id,via,1).isNotEmpty()
    }
    fun options():List<Device>{
        val active=devices()
        val current=active.map{it.id}.toSet()
        return active+remembered.keys.filter{it !in current}.sorted().map{Device(it,peerName(it),listOf("Offline · draft"))}
    }
    fun refresh(){
        if(!closed)maintenance.execute{
            attempts.clear();retry.clear()
            runCatching{lan?.discover()}
            log("Looking for devices in this room")
            if(online!=null)cloud.execute{runCatching{syncOnline()}}
        }
    }
    private fun syncOnline(){
        val client=online?:return
        if(closed || router.paused || router.collision)return
        try{
            val drafts=mail.queued().distinctBy{it.to}.filter{
                it.to!="A" && (it.via=="Internet" || it.via=="Automatic" &&
                    (graph.routes(it.to).isEmpty() || it.mid in failedLocal))
            }
            val rotation=if(drafts.isEmpty())0 else ((System.currentTimeMillis()/6000)%drafts.size).toInt()
            val list=drafts.drop(rotation)+drafts.take(rotation)
            fun cycle(out:List<Draft>)=client.sync(out,{ref,wire,path->
                !closed && router.acceptWire(ref,wire,path)
            },{id,source->delivered(id,source,"Internet")})
            val peers=cycle(list)
            if(closed)return
            internetPeers=peers
            lastOnline=SystemClock.elapsedRealtime()
            internetState="Available · "+peers.size+" peers"
            if(client.needsAck())cycle(emptyList())
        }catch(_:Exception){
            if(SystemClock.elapsedRealtime()-lastOnline>40000)internetPeers=emptyMap()
            internetState="Unavailable · drafts stay on this phone"
        }
    }
    private fun delivered(id:String,target:String,route:String){
        if(closed || !mail.remove(id,target))return
        retry.remove(id);failedLocal.remove(id)
        message("Delivered · "+id.takeLast(6),route,true)
        log("Receipt · "+route)
        outboxState="Delivered · "+route
    }
    private fun drain(){
        if(closed || router.paused || router.collision)return
        val pending=mail.queued()
        pending.firstOrNull{it.to=="A"}?.let{router.offerLaptop(it.mid,it.wire)}
        val now=SystemClock.elapsedRealtime()
        val d=pending.distinctBy{it.to}.firstOrNull{
            it.to!="A" && it.via!="Internet" && (retry[it.mid]?:0)<=now && graph.routes(it.to,it.via).isNotEmpty()
        }?:return
        if(!sending.compareAndSet(false,true))return
        sender.execute{
            try{
                for(path in graph.routes(d.to,d.via)){
                    if(closed || router.paused || router.collision || mail.queued().none{it.mid==d.mid})return@execute
                    if(runCatching{routes.deliver(path,d.mid,d.wire)}.getOrDefault(false)){
                        delivered(d.mid,d.to,path.title{if(it==me)name else peerName(it)}+" · "+path.transport())
                        return@execute
                    }
                }
                failedLocal.add(d.mid)
                retry[d.mid]=SystemClock.elapsedRealtime()+7500
                outboxState="No receipt from "+d.name+" · retrying"
                log(outboxState)
            }finally{sending.set(false)}
        }
    }
    fun draftText(d:Draft)=readWire(d.mid,d.wire,pin,textKey)
    fun cancel(d:Draft){
        if(mail.remove(d.mid,d.to)){
            if(d.to=="A")router.cancelLaptop(d.mid)
            failedLocal.remove(d.mid);retry.remove(d.mid)
            outboxState="Stopped retries for "+d.name
        }
    }
    fun send(id:String,body:String,via:String){
        check(!closed && body.isNotBlank() && !body.startsWith("pae1.")){"Write a message first."}
        check(!router.collision){"Rename this phone first."}
        val target=if(id=="A")router.laptop else peerName(id)
        require(id=="A" || (peerPattern.matches(id) && id!=me))
        val mid=randomId()
        val wire=router.protect(mid,body)
        require(wire.toByteArray().size<=240){"Message too long. Use 240 bytes, or 146 when encrypted."}
        val d=Draft(mid,id,target,if(id=="A")"Laptop" else via,wire,System.currentTimeMillis())
        mail.schedule(d)
        outboxState="Saved · waiting for "+target
        message("For "+target+" · "+mid.takeLast(6),body,true)
        maintenance.execute{runCatching{drain()}}
        if(online!=null && id!="A")cloud.execute{runCatching{syncOnline()}}
    }
    fun finishRoom(){
        closeRoom()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }
    private fun closeRoom():Unit=synchronized(radioLock){
        if(closed)return
        closed=true
        if(active===this)active=null
        maintenance.shutdownNow();sender.shutdownNow();lookup.shutdownNow();cloud.shutdownNow()
        closeLan();ble?.stop();ble=null
    }
    override fun onDestroy(){closeRoom();super.onDestroy()}
}
