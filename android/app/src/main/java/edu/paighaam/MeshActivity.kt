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
    private lateinit var events:TextView
    private lateinit var toggle:Button
    private lateinit var pause:Button
    private lateinit var legacy:Button
    private lateinit var letters:List<Button>
    private var me='C'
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
        label("PAIGHAAM-E-ARSAL     /     PHASE 2",13,accent).typeface=Typeface.DEFAULT_BOLD
        label("Bluetooth mesh",29,white).typeface=Typeface.DEFAULT_BOLD
        label("Choose a different letter on each phone. Copy C’s eight digits onto B and the laptop. Keep this screen open.")
        val row=add(LinearLayout(this))
        letters=IDS.map{letter->button(letter.toString()).apply{
            row.addView(this,LinearLayout.LayoutParams(0,dp(48),1f).apply{marginEnd=dp(6)})
            setOnClickListener{me=letter;update()}
        }}
        label("ROOM CODE   /   8 DIGITS",12,accent)
        code=field("Eight digits")
        code.setText((SecureRandom().nextInt(90000000)+10000000).toString())
        key=field("Optional text key · leave blank for demo",true)
        toggle=add(button("Start mesh")).apply{setOnClickListener{if(router==null)start() else stop("Session stopped here")}}
        pause=add(button("Pause this phone")).apply{setOnClickListener{
            router?.let{it.paused=!it.paused;log(if(it.paused)"Paused by user" else "Resumed by user");update();summary()}
        }}
        status=label("Ready to start",19,white)
        details=label("Wi-Fi is optional. Bluetooth must be on.")
        label("SESSION LOG   /   NEWEST FIRST",12,accent)
        events=label("Use sample messages. Keep the room code private.",14,white)
        events.background=shape(base,Color.rgb(15,20,39));events.setPadding(dp(15),dp(15),dp(15),dp(15))
        legacy=add(button("Open original relay tools")).apply{setOnClickListener{startActivity(Intent(this@MeshActivity,MainActivity::class.java))}}
        update()
    }
    private fun update(){
        val active=router!=null
        letters.forEachIndexed{i,b->b.isEnabled=!active;b.background=if(IDS[i]==me)shape(violet,Color.rgb(63,92,213)) else shape(base,base)}
        code.isEnabled=!active;key.isEnabled=!active
        toggle.text=if(active)"Stop mesh" else "Start mesh as $me"
        toggle.background=if(active)shape(base,base) else shape(violet,Color.rgb(66,104,219))
        pause.visibility=if(active)View.VISIBLE else View.GONE
        pause.text=if(router?.paused==true)"Resume this phone" else "Pause this phone"
        legacy.visibility=if(active)View.GONE else View.VISIBLE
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
            else log("Permission denied. Allow nearby device access or location on older Android.")
        }
    }
    private fun start(){
        val pin=code.text.toString().trim()
        val secret=key.text.toString().trim()
        if(!pin.matches(Regex("[0-9]{8}"))){code.error="Enter eight digits";return}
        if(secret.isNotEmpty()&&!secret.matches(Regex("[0-9a-fA-F]{32}"))){key.error="Enter 32 hex digits or leave blank";return}
        if(permissions().any{checkSelfPermission(it)!=PackageManager.PERMISSION_GRANTED}){
            requestPermissions(permissions(),10);return
        }
        val token=++version
        fun report(s:String)=runOnUiThread{if(version==token)log(s)}
        try{
            lateinit var ble:MeshRadio
            val session=MeshRouter(me,pin,secret,{
                val flags=(if(ip.isEmpty())0 else 1)+(if(ble.isOn())0 else 2)+(if(ble.scanIssue.isEmpty())0 else 4)
                battery().toString(16).padStart(2,'0')+flags+ble.weights()
            },{to,packet,hops->ble.hop(to,packet,hops)},::report)
            ble=MeshRadio(this,me,pin,::battery,::report,session::process)
            router=session;radio=ble;ble.start()
            update();log("Started $me  ·  waiting for nearby phones")
            handler.post(object:Runnable{
                override fun run(){
                    if(token!=version)return
                    val next=runCatching{wifi()}.getOrDefault("")
                    if(lastNet!=next){
                        lan?.stop();lan=null;ip="";lastNet=next
                        if(next.isEmpty())log("No private Wi-Fi link. Bluetooth can still deliver.")
                        else try{
                            lan=MeshLan(next,me,pin,::report,session::process)
                            lan?.start();ip=next
                        }catch(_:Exception){lan?.stop();lan=null;log("LAN unavailable. Check port 43619 and restart.")}
                    }
                    if(lastRadio && !ble.isOn())log("Bluetooth switched off here. Turn it back on and restart the mesh.")
                    lastRadio=ble.isOn()
                    summary();handler.postDelayed(this,2200)
                }
            })
        }catch(e:Exception){stop(e.message?:"Cannot start Bluetooth")}
    }
    private fun summary(){
        val ble=radio?:return
        val state=when{
            router?.paused==true->"Paused here"
            !ble.isOn()->"Bluetooth off"
            !ble.ready->"Waiting for advertising"
            else->"Listening"
        }
        status.text="$me   /   $state   ·   "+battery().let{if(it>100)"Battery unknown" else "$it%"}
        details.text=ble.describe()+"\n"+if(ip.isEmpty())"Wi-Fi unavailable · Bluetooth only" else "Wi-Fi  ·  $ip"
    }
    private fun stop(reason:String){
        ++version;lastNet=null;lastRadio=true;ip=""
        lan?.stop();radio?.stop();lan=null;radio=null;router=null
        status.text="Stopped";details.text=reason;update();log(reason)
    }
    override fun onStop(){
        if(router!=null)stop("App left the foreground. Tap Start mesh to resume.")
        super.onStop()
    }
}
