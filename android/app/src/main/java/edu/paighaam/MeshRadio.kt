@file:Suppress("DEPRECATION")
package edu.paighaam
import android.annotation.SuppressLint
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.Context
import android.os.ParcelUuid
import android.os.SystemClock
import java.io.ByteArrayOutputStream
import java.util.UUID
import java.util.concurrent.*

private fun now()=SystemClock.elapsedRealtime()

// A peripheral on the upstream link, a central on the downstream link.
@SuppressLint("MissingPermission")
class MeshRadio(private val context:Context,private val me:String,private val pin:String,
                private val log:(String)->Unit,
                private val process:(ByteArray,String)->String) {
    private val serviceId=UUID.fromString(MESH_SERVICE)
    private val dataId=UUID.fromString(MESH_WRITE)
    private val receiptId=UUID.fromString(MESH_READ)
    private val manager=context.getSystemService(BluetoothManager::class.java)
    private val prefix=prefixFor(pin)
    private class Link {
        val buffer=ByteArrayOutputStream()
        @Volatile var reply="W"
        @Volatile var page=0
        @Volatile var busy=false
    }
    private data class Seen(val id:String,val device:BluetoothDevice,val rssi:Int,val time:Long)
    private val nearby=ConcurrentHashMap<String,Seen>()
    private val worker=Executors.newFixedThreadPool(2)
    private val slots=Semaphore(4)
    private val outgoing=Semaphore(1)
    private val held=ConcurrentHashMap<String,Session>()
    private val failures=ConcurrentHashMap<String,String>()
    private var sampleIndex=0
    private val sampler=Executors.newSingleThreadScheduledExecutor()
    fun diagnostics()=failures.toMap()
    fun connected()=held.filterValues{it.connected}.keys
    fun readings():Map<String,Int> = peers().mapNotNull{(id,rows)->
        val s=rows.singleOrNull()
        if(s!=null && s.rssi in -126..-1 && now()-s.time<=10000)id to s.rssi else null
    }.toMap()
    @Volatile private var scanner:BluetoothLeScanner?=null
    @Volatile var ready=false
    @Volatile var scanIssue=""
    private val scan=object:ScanCallback(){
        override fun onScanFailed(errorCode:Int){
            scanIssue="Scan failed ($errorCode). Wait 30 seconds, then restart."
            log(scanIssue)
        }
        override fun onScanResult(callbackType:Int,result:ScanResult){
            if(closed)return
            val u=result.scanRecord?.serviceUuids?.firstOrNull{it.toString().startsWith(prefix)}?.toString()?:return
            val id=u.takeLast(8)
            if(peerPattern.matches(id) && id!=me){
                val old=nearby.put(result.device.address,Seen(id,result.device,result.rssi,now()))
                if(old==null)log("Found $id  ·  Bluetooth")
            }
        }
    }
    private fun peers():Map<String,List<Seen>> {
        val time=now()
        nearby.entries.forEach{if(time-it.value.time>22000 && held[it.value.id]?.connected!=true && nearby.remove(it.key,it.value))log("${it.value.id}  ·  no beacon for 22 s. Cause unknown.")}
        return nearby.values.groupBy{it.id}.mapValues{(id,rows)->
            val active=held[id]?.takeIf{it.connected}
            // Rotating advertisements must not displace an already connected device.
            if(active==null)rows else rows.filter{it.device==active.device}.ifEmpty{rows}
        }
    }
    fun isOn()=runCatching{manager?.adapter?.isEnabled==true}.getOrDefault(false)
    fun peerIds():Set<String> = if(!isOn() || scanIssue.isNotEmpty())emptySet() else
        peers().filterValues{it.size==1}.keys.take(24).toSet()
    fun weights():String {
        if(!isOn() || scanIssue.isNotEmpty())return ""
        return peers().values.mapNotNull { it.singleOrNull() }.sortedByDescending{it.rssi}.take(24)
            .joinToString(","){it.id+if(it.rssi in -126..-1 && now()-it.time<=10000)cost(it.rssi) else 9}
    }
    fun describe():String {
        if(!isOn())return "Bluetooth off · waiting for it to return"
        val found=peers()
        return when {
            scanIssue.isNotEmpty()->scanIssue
            found.values.any{it.size>1}->"Duplicate Bluetooth ID. Restart both sessions and scan again."
            found.isEmpty()->"Waiting for other Bluetooth phones"
            found.size==1->"1 nearby Bluetooth phone"
            else->found.size.toString()+" nearby Bluetooth phones"
        }
    }
    private val links = ConcurrentHashMap<BluetoothDevice, Link>()
    @Volatile private var server: BluetoothGattServer? = null
    @Volatile private var advertiser: BluetoothLeAdvertiser? = null
    @Volatile private var closed = false

    private val ad = object : AdvertiseCallback() {
        override fun onStartSuccess(settingsInEffect: AdvertiseSettings) {
            if (closed) runCatching { advertiser?.stopAdvertising(this) }
            else {ready=true;log("Bluetooth ready  ·  advertising")}
        }
        override fun onStartFailure(errorCode: Int) {
            scanIssue="Advertising failed ($errorCode). Restart Bluetooth or use Wi-Fi."; log(scanIssue)
        }
    }

    private val callbacks = object : BluetoothGattServerCallback() {
        override fun onServiceAdded(status: Int, service: BluetoothGattService) {
            if (closed) return
            if (status != BluetoothGatt.GATT_SUCCESS) { scanIssue="Bluetooth service registration failed."; log(scanIssue); return }
            val settings = AdvertiseSettings.Builder().setConnectable(true)
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY).build()
            val data = AdvertiseData.Builder().addServiceUuid(ParcelUuid.fromString(advert(pin,me))).build()
            try { advertiser?.startAdvertising(settings, data, ad) }
            catch (_: Exception) { scanIssue="Advertising unavailable. Check permissions.";log(scanIssue) }
        }

        override fun onConnectionStateChange(device: BluetoothDevice, status: Int, newState: Int) {
            if (newState == BluetoothProfile.STATE_DISCONNECTED) links.remove(device)
            if (newState == BluetoothProfile.STATE_CONNECTED) links[device] = Link()
        }

        override fun onCharacteristicReadRequest(device: BluetoothDevice, requestId: Int,
                                                 offset: Int, characteristic: BluetoothGattCharacteristic) {
            val link=links[device]
            val value = (if(link==null)"W" else pageOf(link.reply,link.page)).toByteArray()
            val ok = characteristic.uuid == receiptId && offset in 0..value.size
            runCatching {
                server?.sendResponse(device, requestId, if (ok) 0 else BluetoothGatt.GATT_INVALID_OFFSET,
                    offset, if (ok) value.copyOfRange(offset, value.size) else null)
            }
        }

        override fun onCharacteristicWriteRequest(device: BluetoothDevice, requestId: Int,
            characteristic: BluetoothGattCharacteristic, preparedWrite: Boolean, responseNeeded: Boolean,
            offset: Int, value: ByteArray) {
            if (closed) return
            val link = links.computeIfAbsent(device) { Link() }
            var status = BluetoothGatt.GATT_SUCCESS
            try {
                require(characteristic.uuid == dataId && offset == 0 && !preparedWrite)
                synchronized(link){
                    require(!link.busy && value.isNotEmpty() && link.buffer.size()+value.size<=MAX_FRAME)
                    if(value.size==2 && value[0]==(-1).toByte()){
                        require(link.buffer.size()==0)
                        link.page=value[1].toInt() and 255
                        return@synchronized
                    }
                    link.page=0
                    val end=value.indexOf(10.toByte())
                    require(end<0 || end==value.lastIndex)
                    link.reply="W"
                    link.buffer.write(value)
                    if(end>=0){
                        val bytes=link.buffer.toByteArray()
                        link.buffer.reset()
                        require(slots.tryAcquire())
                        link.busy=true
                        worker.execute{
                            val answer=try{if(closed)"X" else process(bytes,"Bluetooth")}catch(_:Exception){"X"}
                            synchronized(link){link.busy=false;link.reply=answer}
                            slots.release()
                        }
                    }
                }
            } catch (_: Exception) {
                synchronized(link) { link.buffer.reset() }
                status = BluetoothGatt.GATT_FAILURE
            }
            if (responseNeeded) runCatching { server?.sendResponse(device, requestId, status, 0, null) }
        }
    }

    fun start() {
        val manager = context.getSystemService(BluetoothManager::class.java)
        val adapter = manager?.adapter ?: error("No Bluetooth adapter")
        check(adapter.isEnabled) { "Turn on Bluetooth and try again" }
        advertiser = adapter.bluetoothLeAdvertiser ?: error("BLE advertising unavailable. Swap phones.")
        val gatt = manager.openGattServer(context, callbacks) ?: error("No GATT server")
        server = gatt
        val service = BluetoothGattService(serviceId, BluetoothGattService.SERVICE_TYPE_PRIMARY)
        service.addCharacteristic(BluetoothGattCharacteristic(dataId,
            BluetoothGattCharacteristic.PROPERTY_WRITE, BluetoothGattCharacteristic.PERMISSION_WRITE))
        service.addCharacteristic(BluetoothGattCharacteristic(receiptId,
            BluetoothGattCharacteristic.PROPERTY_READ, BluetoothGattCharacteristic.PERMISSION_READ))
        check(gatt.addService(service)) { "Could not start GATT service" }
        scanner=adapter.bluetoothLeScanner?:error("BLE scanning unavailable")
        val filter=ScanFilter.Builder().setServiceUuid(ParcelUuid.fromString(prefix+"00000000"),
            ParcelUuid.fromString("ffffffff-ffff-ffff-ffff-ffff00000000")).build()
        scanner?.startScan(listOf(filter),ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),scan)
        sampler.scheduleWithFixedDelay({
            if(!closed && outgoing.tryAcquire()){
                try{
                    val devices=held.entries.toList()
                    val next=if(devices.isEmpty())null else devices[(sampleIndex++ and Int.MAX_VALUE)%devices.size].key
                    for((id,session) in devices){
                        if(!session.connected || now()-session.used>85000){
                            if(held.remove(id,session))session.close()
                        }else if(id==next)runCatching{
                            if(session.gatt?.readRemoteRssi()==true)session.rssiResult.poll(1200,TimeUnit.MILLISECONDS)
                        }
                    }
                }finally{outgoing.release()}
            }
        },2,2,TimeUnit.SECONDS)
    }

    // One client per peer. Keep callbacks and queues private to a single GATT lifetime.
    private inner class Session(val id:String,val device:BluetoothDevice){
        val events=LinkedBlockingQueue<String>()
        val rssiResult=LinkedBlockingQueue<Boolean>(1)
        @Volatile var gatt:BluetoothGatt?=null
        @Volatile var connected=false
        @Volatile var used=now()
        @Volatile var reason=""
        @Volatile var disposed=false
        lateinit var tx:BluetoothGattCharacteristic
        lateinit var rx:BluetoothGattCharacteristic
        val callback=object:BluetoothGattCallback(){
            override fun onConnectionStateChange(g:BluetoothGatt,status:Int,newState:Int){
                if(disposed)return
                if(status!=0 || newState==BluetoothProfile.STATE_DISCONNECTED){
                    connected=false
                    reason="Disconnected · GATT status $status"
                    failures[id]=reason
                    events.offer("!")
                }else if(newState==BluetoothProfile.STATE_CONNECTED)events.offer("+")
            }
            override fun onServicesDiscovered(g:BluetoothGatt,status:Int){
                if(status!=0)reason="Service discovery failed · GATT $status"
                events.offer(if(status==0)"S" else "!")
            }
            override fun onCharacteristicWrite(g:BluetoothGatt,c:BluetoothGattCharacteristic,status:Int){
                if(status!=0)reason="Write failed · GATT $status"
                events.offer(if(status==0)"W" else "!")
            }
            private fun read(value:ByteArray,status:Int){
                if(status!=0)reason="Read failed · GATT $status"
                events.offer(if(status==0)"="+String(value) else "!")
            }
            override fun onCharacteristicRead(g:BluetoothGatt,c:BluetoothGattCharacteristic,status:Int)=read(c.value?:byteArrayOf(),status)
            override fun onCharacteristicRead(g:BluetoothGatt,c:BluetoothGattCharacteristic,value:ByteArray,status:Int)=read(value,status)
            override fun onReadRemoteRssi(g:BluetoothGatt,rssi:Int,status:Int){
                if(status==0 && rssi in -126..-1 && !closed && !disposed)
                    nearby[device.address]=Seen(id,device,rssi,now())
                rssiResult.offer(true)
            }
        }
        fun close(){
            disposed=true
            connected=false
            events.offer("!")
            gatt?.let{g->runCatching{g.disconnect()};runCatching{g.close()}}
        }
        fun transfer(raw:ByteArray,hops:Int):String{
            val deadline=now()+12500L*hops+2500
            fun waitFor(mark:String,limit:Long):String{
                val result=events.poll(minOf(deadline-now(),limit).coerceAtLeast(1),TimeUnit.MILLISECONDS)
                    ?:throw HopError('T')
                if(!result.startsWith(mark))throw HopError('G')
                return result.drop(1)
            }
            if(!connected){
                val first=device.connectGatt(context,false,callback,BluetoothDevice.TRANSPORT_LE)?:throw HopError('G')
                gatt=first
                if(closed||disposed){close();throw HopError('B')}
                waitFor("+",6500)
                if(!first.discoverServices())throw HopError('G')
                waitFor("S",4200)
                val service=first.getService(serviceId)?:throw HopError('G')
                tx=service.getCharacteristic(dataId)?:throw HopError('G')
                rx=service.getCharacteristic(receiptId)?:throw HopError('G')
                connected=true
                log("Bluetooth link open · "+id.takeLast(4))
            }
            val g=gatt?:throw HopError('G')
            val data=if(raw.last()==10.toByte())raw else raw+10.toByte()
            tx.writeType=BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
            for(i in data.indices step 20){
                if(closed||now()>deadline)throw HopError('T')
                tx.value=data.copyOfRange(i,minOf(data.size,i+20))
                if(!g.writeCharacteristic(tx))throw HopError('G')
                waitFor("W",2700)
            }
            val pages=StringBuilder()
            var page=0
            while(!closed && now()<deadline){
                if(!g.readCharacteristic(rx))throw HopError('G')
                val answer=waitFor("=",2500)
                if(page==0 && answer=="W"){Thread.sleep(200);continue}
                if(!answer.startsWith("+") || answer.length<20)return pages.append(answer).toString()
                pages.append(answer.drop(1))
                if(++page>60)throw HopError('R')
                tx.value=byteArrayOf((-1).toByte(),page.toByte())
                if(!g.writeCharacteristic(tx))throw HopError('G')
                waitFor("W",2700)
            }
            throw HopError('T')
        }
    }

    fun hop(to:String,raw:ByteArray,hops:Int):String {
        if(closed||!isOn())throw HopError('B')
        val list=peers()[to]?:throw HopError('N')
        val target=list.singleOrNull()?.device?:throw HopError('C')
        if(!outgoing.tryAcquire(2,TimeUnit.SECONDS))throw HopError('T')
        try{
            if(closed)throw HopError('B')
            val current=held[to]
            if(current!=null && (!current.connected || current.device!=target))held.remove(to)?.close()
            if(!held.containsKey(to) && held.size>=4)
                held.values.minByOrNull{it.used}?.let{held.remove(it.id)?.close()}
            val session=held.getOrPut(to){Session(to,target)}
            try{
                val result=session.transfer(raw,hops)
                session.used=now()
                failures.remove(to)
                return result
            }catch(e:Exception){
                val reason=session.reason.ifEmpty{if(e is HopError && e.reason=='T')"Bluetooth timed out" else "GATT exchange failed"}
                failures[to]=reason
                log(to.takeLast(4)+" · "+reason+" · retry on next contact")
                held.remove(to)?.close()
                throw e
            }
        }finally{outgoing.release()}
    }
    fun stop(){
        closed=true;ready=false
        runCatching{scanner?.stopScan(scan)}
        runCatching{advertiser?.stopAdvertising(ad)}
        runCatching{server?.close()}
        sampler.shutdownNow();held.values.forEach{it.close()};held.clear()
        links.clear();worker.shutdownNow()
    }
}
