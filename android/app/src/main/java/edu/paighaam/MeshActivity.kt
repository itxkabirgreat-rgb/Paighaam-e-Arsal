package edu.paighaam

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.*
import android.os.*
import android.text.InputType
import android.view.*
import android.widget.*
import java.net.Inet4Address
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.*

class MeshActivity:Activity(){
    private lateinit var column:LinearLayout
    private lateinit var code:EditText
    private lateinit var key:EditText
    private lateinit var status:TextView
    private lateinit var details:TextView
    private lateinit var inbox:TextView
    private lateinit var displayName:EditText
    private lateinit var events:TextView
    private lateinit var toggle:Button
    private lateinit var pause:Button
    private lateinit var legacy:Button
    private lateinit var transports: List<Button>
    private lateinit var compose:EditText
    private lateinit var send:Button
    private lateinit var messages:TextView
    private lateinit var identity:TextView
    private lateinit var instructions:TextView
    private lateinit var newCode:Button
    private lateinit var nameLabel:TextView
    private lateinit var me:String
    private var userName=""
    private var mode=0
    private var wantRadio=false
    private var radioError=""
    private var room=""
    @Volatile private var radio:MeshRadio?=null
    private var lan:MeshLan?=null
    private var router:MeshRouter?=null
    @Volatile private var ip=""
    private var lastNet:String?=null
    private var lastRadio=true
    private var version=0
    private val handler=Handler(Looper.getMainLooper())
    private val clock=SimpleDateFormat("HH:mm:ss",Locale.US)
    private val accent=Color.rgb(94,236,212)
    private val white=Color.rgb(245,245,255)
    private val dim=Color.rgb(180,184,214)
    private val base=Color.rgb(27,30,53)
    private val violet=Color.rgb(105,69,224)
    private fun dp(n:Int)=(n*resources.displayMetrics.density).toInt()
    private fun shape(vararg colors:Int)=GradientDrawable(GradientDrawable.Orientation.TL_BR,colors).apply{cornerRadius=dp(15).toFloat()}
    private fun <T:View> add(v:T,gap:Int=12):T{
        column.addView(v,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(gap)})
        return v
    }
    private fun label(s:String,size:Int=15,tone:Int=dim)=add(TextView(this).apply{
        text=s;textSize=size.toFloat();setTextColor(tone);setLineSpacing(dp(3).toFloat(),1f)
    })
    private fun button(s:String)=Button(this).apply{
        text=s;textSize=16f;isAllCaps=false;background=shape(base,base);setTextColor(white)
        typeface=Typeface.DEFAULT_BOLD;minHeight=dp(48)
    }
    private fun field(s:String,secret:Boolean=false)=add(EditText(this).apply{
        hint=s;textSize=17f;setHintTextColor(dim);setTextColor(white);setSingleLine(true)
        inputType=if(secret)InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD else InputType.TYPE_CLASS_NUMBER
        background=shape(base,base);setPadding(dp(17),dp(14),dp(17),dp(14));isSaveEnabled=false
    })
    private fun log(s:String){events.text=(clock.format(Date())+"   "+s+"\n\n"+events.text).take(3800)}
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        val scroll=ScrollView(this).apply{background=shape(Color.rgb(21,18,49),Color.rgb(7,12,24))}
        column=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(20),dp(14),dp(20),dp(38))}
        scroll.addView(column)
        scroll.setOnApplyWindowInsetsListener{v,i->
            @Suppress("DEPRECATION")
            v.setPadding(i.systemWindowInsetLeft,i.systemWindowInsetTop,i.systemWindowInsetRight,i.systemWindowInsetBottom);i}
        setContentView(scroll)
        val prefs=getPreferences(MODE_PRIVATE)
        me=prefs.getString("identity",null)?.takeIf{peerPattern.matches(it)} ?: UUID.randomUUID().toString().take(8)
        prefs.edit().putString("identity",me).apply()
        label("PAIGHAAM-E-ARSAL",14,accent).typeface=Typeface.DEFAULT_BOLD
        identity=label("Join a room",28,white).apply{typeface=Typeface.DEFAULT_BOLD}
        instructions=label("Give each device a unique name. Enter the same room code on each phone and the laptop.")
        nameLabel=label("DEVICE NAME",12,accent)
        displayName=field("Your device name")
        displayName.inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS
        displayName.filters=arrayOf(android.text.InputFilter.LengthFilter(24))
        displayName.setText(prefs.getString("name","").orEmpty().take(24).ifBlank{Build.MODEL.take(17)+" "+me.takeLast(4)})
        label("CONNECTION",12,accent)
        val row=add(LinearLayout(this))
        transports=listOf("Automatic","Bluetooth","Wi-Fi").mapIndexed{i,title->
            button(title).apply {
                textSize=14f;setPadding(0,0,0,0)
                row.addView(this,LinearLayout.LayoutParams(0,dp(48),1f).apply{marginEnd=dp(4)})
                setOnClickListener{mode=i;update()}
            }
        }
        label("ROOM CODE",12,accent)
        code=field("Eight digits")
        code.filters=arrayOf(android.text.InputFilter.LengthFilter(8))
        newCode=add(button("Generate a room code")).apply{setOnClickListener{
            code.setText((SecureRandom().nextInt(90000000)+10000000).toString())
        }}
        newCode.performClick()
        key=field("Optional text key · leave blank for demo",true)
        toggle=add(button("Join room")).apply{setOnClickListener{if(router==null)start() else stop("Left the room")}}
        status=label("Ready to join",17,white)
        details=label("Keep this screen open while connected.",14)
        messages=label("MESSAGES",12,accent)
        inbox=label("Messages from your laptop will appear here.",16,white).apply{
            background=shape(Color.rgb(37,38,83),base)
            setPadding(dp(16),dp(16),dp(16),dp(16))
            setTextIsSelectable(true)
        }
        compose=field("Write a message to the laptop")
        compose.inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        compose.setSingleLine(false);compose.maxLines=4
        send=add(button("Send to laptop")).apply{
            background=shape(violet,Color.rgb(56,99,206))
            setOnClickListener {
                val session=router ?: return@setOnClickListener
                val body=compose.text.toString().trim()
                try{
                    session.queue(body)
                    appendMessage("You · queued for next scan",body)
                    compose.text.clear()
                    summary()
                }catch(e:Exception){compose.error=e.message}
            }
        }
        pause=add(button("Pause this phone")).apply{setOnClickListener{
            router?.let{it.paused=!it.paused;log(if(it.paused)"Paused by user" else "Resumed by user");update();summary()}
        }}
        label("SESSION LOG",12,accent)
        events=label("Keep your room code private.",14,white)
        events.background=shape(base,Color.rgb(15,20,39));events.setPadding(dp(15),dp(15),dp(15),dp(15))
        legacy=add(button("Open original relay tools")).apply{setOnClickListener{startActivity(Intent(this@MeshActivity,MainActivity::class.java))}}
        update()
    }
    private fun appendMessage(by:String,body:String) {
        inbox.text=(clock.format(Date())+"  ·  "+by+"\n"+body+"\n\n"+inbox.text).take(6000)
    }
    private fun update(){
        val active=router!=null
        transports.forEachIndexed{i,b->b.isEnabled=!active;b.background=if(i==mode)shape(violet,Color.rgb(63,92,213)) else shape(base,base)}
        listOf(displayName,nameLabel,key,newCode,instructions,legacy).forEach{it.visibility=if(active)View.GONE else View.VISIBLE}
        listOf(pause,messages,inbox,compose,send).forEach{it.visibility=if(active)View.VISIBLE else View.GONE}
        identity.text=if(active)userName else "Join a room"
        code.isEnabled=!active
        toggle.text=if(active)"Leave room" else "Join room"
        toggle.background=if(active)shape(base,base) else shape(violet,Color.rgb(66,104,219))
        pause.text=if(router?.paused==true)"Resume this phone" else "Pause this phone"
        if(active)window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
    private fun battery()=getSystemService(BatteryManager::class.java)?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)?.takeIf{it in 0..100}?:101
    @Suppress("DEPRECATION")
    private fun wifi():String{
        val cm=getSystemService(ConnectivityManager::class.java)?:return ""
        for(net in cm.allNetworks){
            if(cm.getNetworkCapabilities(net)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)!=true)continue
            val ip=cm.getLinkProperties(net)?.linkAddresses?.firstOrNull{it.address is Inet4Address}?.address?.hostAddress
            if(ip!=null&&privateIp(ip))return ip
        }
        return ""
    }
    private fun permissions()=if(Build.VERSION.SDK_INT>=31)arrayOf(Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT,Manifest.permission.BLUETOOTH_ADVERTISE)
        else arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
    override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<out String>,results:IntArray){
        super.onRequestPermissionsResult(requestCode,permissions,results)
        if(requestCode==10 && router==null){
            if(results.isNotEmpty()&&results.all{it==PackageManager.PERMISSION_GRANTED})start()
            else if(mode==0)start(allowBluetooth=false)
            else {
                status.text="Bluetooth permission denied"
                details.text="Allow Nearby devices or Location on older Android, or choose Wi-Fi."
                log(details.text.toString())
            }
        }
    }
    private fun start(allowBluetooth:Boolean=true){
        val pin=code.text.toString().trim()
        val chosen=displayName.text.toString().trim()
        if(chosen.isEmpty() || chosen.any{it.isISOControl()}){
            displayName.error="Enter a device name";return
        }
        val secret=key.text.toString().trim()
        if(!pin.matches(Regex("[0-9]{8}"))){code.error="Enter eight digits";return}
        if(secret.isNotEmpty()&&!secret.matches(Regex("[0-9a-fA-F]{32}"))){key.error="Enter 32 hex digits or leave blank";return}
        if(allowBluetooth && mode!=2 && permissions().any{checkSelfPermission(it)!=PackageManager.PERMISSION_GRANTED}){
            requestPermissions(permissions(),10);return
        }
        userName=chosen
        getPreferences(MODE_PRIVATE).edit().putString("name",userName).apply()
        if(room!=pin){room=pin;inbox.text="";compose.text.clear();events.text=""}
        inbox.hint="Waiting for your first message"
        wantRadio=allowBluetooth && mode!=2
        radioError=if(allowBluetooth)"" else "Bluetooth permission denied. Using Wi-Fi only."
        val token=++version
        fun report(s:String)=runOnUiThread{if(version==token)log(s)}
        try{
            val localName=userName
            val session=MeshRouter(me,pin,secret,{
                val ble=radio
                val flags=(if(ip.isEmpty())0 else 1)+(if(ble?.isOn()==true)0 else 2)+
                    (if(radioError.isEmpty() && ble?.scanIssue.isNullOrEmpty())0 else 4)+(if(!wantRadio)8 else 0)
                listOf(battery().toString(),flags.toString(),encoded(localName),ble?.weights().orEmpty()).joinToString("|")
            },{to,packet,hops->radio?.hop(to,packet,hops)?:throw HopError('B')},{entry->
                report(entry)
                if(entry.startsWith("Laptop received reply"))runOnUiThread{if(version==token)appendMessage("Receipt",entry)}
            },{text,path,ref->runOnUiThread {
                if(version==token){
                    appendMessage("$path  ·  $ref",text)
                    Toast.makeText(this,"Message received from "+path.substringBefore(" → "),Toast.LENGTH_SHORT).show()
                }
            }})
            router=session
            if(wantRadio)try {
                val ble=MeshRadio(this,me,pin,::report,session::process)
                radio=ble;ble.start()
            }catch(e:Exception){
                radio?.stop();radio=null
                radioError=e.message?:"Cannot start Bluetooth"
                if(mode==1)throw e
                log(radioError+" · Looking for Wi-Fi.")
            }
            update();log("Joined as $userName · waiting for laptop scan")
            handler.post(object:Runnable{
                override fun run(){
                    if(token!=version)return
                    val next=if(mode==1)"" else runCatching{wifi()}.getOrDefault("")
                    if(lastNet!=next){
                        lan?.stop();lan=null;ip="";lastNet=next
                        if(next.isEmpty())log(if(mode==1)"Bluetooth only" else "Waiting for a private Wi-Fi network.")
                        else try{
                            lan=MeshLan(next,me,pin,::report,session::process)
                            lan?.start();ip=next
                        }catch(_:Exception){lan?.stop();lan=null;log("LAN unavailable. Check port 43619 and restart.")}
                    }
                    if(lastRadio && radio?.isOn()==false)log("Bluetooth switched off here. Turn it back on and restart the mesh.")
                    lastRadio=radio?.isOn()==true
                    summary();handler.postDelayed(this,2200)
                }
            })
        }catch(e:Exception){stop(e.message?:"Cannot start Bluetooth")}
    }
    private fun summary(){
        val session=router?:return
        val ble=radio
        val state=when{
            session.collision->"Name already exists. Leave the room and rename this phone."
            session.paused->"Paused on this phone"
            !wantRadio && ip.isEmpty()->"Join a private Wi-Fi network"
            ble?.ready==true && ble.isOn() && ip.isNotEmpty()->"Listening on Bluetooth and Wi-Fi"
            ip.isNotEmpty()->"Listening on Wi-Fi"
            ble?.isOn()!=true->"Bluetooth unavailable"
            !ble.ready->"Waiting for Bluetooth advertising"
            else->"Listening on Bluetooth"
        }
        status.text=state
        details.text=listOfNotNull(ble?.describe(),radioError.ifEmpty{null},if(ip.isEmpty())null else "Wi-Fi  ·  $ip",
            "Keep this screen open. The laptop collects replies on Scan.").joinToString("\n")
        send.isEnabled=!session.paused && !session.waiting() && !session.collision
        send.text=if(session.waiting())"Queued · scan on the laptop" else "Send to "+session.laptop
    }
    private fun stop(reason:String){
        ++version;lastNet=null;lastRadio=true;ip=""
        lan?.stop();radio?.stop();lan=null;radio=null;router=null
        status.text="Stopped";details.text=reason;update();log(reason)
    }
    override fun onStop(){
        if(router!=null)stop("App left the foreground. Tap Join room to resume.")
        super.onStop()
    }
}
