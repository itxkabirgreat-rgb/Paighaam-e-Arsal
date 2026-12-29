package edu.paighaam

import android.annotation.SuppressLint
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.Context
import android.os.ParcelUuid
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore

// Nearby devices permission is checked by MainActivity before starting the radio.
@SuppressLint("MissingPermission")
class Radio(private val context: Context, private val relay: Relay, private val log: (String) -> Unit) {
    private val serviceId = UUID.fromString("bdd00b10-639c-4cdc-b771-bab1193c3e21")
    private val dataId = UUID.fromString("bdd00b11-639c-4cdc-b771-bab1193c3e21")
    private val receiptId = UUID.fromString("bdd00b12-639c-4cdc-b771-bab1193c3e21")
    private val worker = Executors.newSingleThreadExecutor()
    private val slots = Semaphore(4)
    private class Link {
        var partial = Fragments()
        @Volatile var reply = "W"
    }
    private val links = ConcurrentHashMap<BluetoothDevice, Link>()
    @Volatile private var server: BluetoothGattServer? = null
    @Volatile private var advertiser: BluetoothLeAdvertiser? = null
    @Volatile private var closed = false

    private val ad = object : AdvertiseCallback() {
        override fun onStartSuccess(settingsInEffect: AdvertiseSettings) {
            if (closed) runCatching { advertiser?.stopAdvertising(this) }
            else log("Bluetooth ready  ·  awaiting laptop")
        }
        override fun onStartFailure(errorCode: Int) {
            log("BLE advertising failed ($errorCode). Try another relay phone.")
        }
    }

    private val callbacks = object : BluetoothGattServerCallback() {
        override fun onServiceAdded(status: Int, service: BluetoothGattService) {
            if (closed) return
            if (status != BluetoothGatt.GATT_SUCCESS) { log("Could not register BLE service"); return }
            val settings = AdvertiseSettings.Builder().setConnectable(true)
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY).build()
            val data = AdvertiseData.Builder().addServiceUuid(ParcelUuid(serviceId)).build()
            try { advertiser?.startAdvertising(settings, data, ad) }
            catch (_: Exception) { log("Advertising unavailable. Check Bluetooth and permissions.") }
        }

        override fun onConnectionStateChange(device: BluetoothDevice, status: Int, newState: Int) {
            if (newState == BluetoothProfile.STATE_DISCONNECTED) links.remove(device)
            if (newState == BluetoothProfile.STATE_CONNECTED) links[device] = Link()
        }

        override fun onCharacteristicReadRequest(device: BluetoothDevice, requestId: Int,
                                                 offset: Int, characteristic: BluetoothGattCharacteristic) {
            val value = (links[device]?.reply ?: "W").toByteArray()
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
                val packet = synchronized(link) { link.partial.add(value) }
                if (packet != null) {
                    if (slots.tryAcquire()) {
                        link.reply = "W" + packet.id
                        // Never wait on a network socket inside an Android Bluetooth callback.
                        worker.execute {
                            try { if (!closed) link.reply = relay.handle(packet) }
                            finally { slots.release() }
                        }
                    } else link.reply = "F" + packet.id
                }
            } catch (_: Exception) {
                synchronized(link) { link.partial = Fragments() }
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
    }

    fun stop() {
        closed = true
        runCatching { advertiser?.stopAdvertising(ad) }
        runCatching { server?.close() }
        server = null
        links.clear()
        worker.shutdownNow()
    }
}
