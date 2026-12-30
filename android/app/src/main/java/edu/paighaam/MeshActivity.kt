package edu.paighaam

import android.Manifest
import android.animation.ValueAnimator
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.os.*
import android.text.InputFilter
import android.text.InputType
import android.view.*
import android.widget.*
import java.security.SecureRandom
import java.util.UUID
import kotlin.math.*

private val night=Color.rgb(8,13,30)
private val card=Color.rgb(21,30,57)
private val ink=Color.rgb(243,247,255)
private val muted=Color.rgb(173,191,222)
private val mint=Color.rgb(98,238,214)
private val violet=Color.rgb(107,72,247)
private val blue=Color.rgb(41,104,225)
private val coral=Color.rgb(255,147,154)

private class SignalBanner(context:Context):View(context){
    private val pen=Paint(Paint.ANTI_ALIAS_FLAG)
    private val dots=floatArrayOf(.12f,.6f,.48f,.20f,.87f,.6f,.52f,.85f)
    private val edges=intArrayOf(0,1,1,2,2,3,3,0,0,2)
    private val unit=resources.displayMetrics.density
    override fun onDraw(canvas:Canvas){
        val animate=ValueAnimator.areAnimatorsEnabled()
        val phase=if(animate)(SystemClock.uptimeMillis()%4000)/4000f else .38f
        pen.strokeWidth=1.3f*unit
        for(i in edges.indices step 2){
            val a=edges[i]*2;val b=edges[i+1]*2
            val x=dots[a]*width;val y=dots[a+1]*height
            val dx=dots[b]*width;val dy=dots[b+1]*height
            pen.color=Color.argb(140,154,179,255)
            canvas.drawLine(x,y,dx,dy,pen)
            val t=(phase*2+i*.13f)%1f
            pen.color=mint
            canvas.drawCircle(x+(dx-x)*t,y+(dy-y)*t,2.2f*unit,pen)
        }
        for(i in dots.indices step 2){
            val x=dots[i]*width;val y=dots[i+1]*height
            pen.color=Color.argb(52,116,214,255)
            canvas.drawCircle(x,y,(10+3*sin(phase*2*PI+i)).toFloat()*unit,pen)
            pen.color=if(i==2)mint else ink
            canvas.drawCircle(x,y,4*unit,pen)
        }
        if(animate && isShown && windowVisibility==VISIBLE)postInvalidateDelayed(42)
    }
    override fun onWindowVisibilityChanged(visibility:Int){super.onWindowVisibilityChanged(visibility);if(visibility==VISIBLE)invalidate()}
}

class MeshActivity:Activity(){
    private val main=Handler(Looper.getMainLooper())
    private val prefs by lazy {getPreferences(MODE_PRIVATE)}
    private val me by lazy {
        prefs.getString("identity",null)?.takeIf{peerPattern.matches(it)} ?:
          UUID.randomUUID().toString().take(8).also{prefs.edit().putString("identity",it).apply()}
    }
    private var mode=0
    private var tab=0
    private var via="Automatic"
    private var selected=""
    private var visibleRoom:RoomService?=null
    private var joining=0L
    private var draft=""
    private var roomCode=""
    private var seen=-1L
    private var roster=""
    private lateinit var body:LinearLayout
    private lateinit var detail:TextView
    private lateinit var deviceName:EditText
    private lateinit var code:EditText
    private lateinit var key:EditText
    private lateinit var join:Button
    private lateinit var online:CheckBox
    private lateinit var drafts:LinearLayout
    private var draftKey=""
    private lateinit var target:Button
    private lateinit var route:Button
    private lateinit var compose:EditText
    private lateinit var send:Button
    private lateinit var status:TextView
    private lateinit var chat:LinearLayout
    private lateinit var devices:LinearLayout
    private lateinit var network:TextView
    private lateinit var log:TextView
    private lateinit var pause:Button
    private val choices=listOf("Automatic","Bluetooth","Wi-Fi")
    private fun dp(n:Int)=(resources.displayMetrics.density*n).roundToInt()
    private fun shape(a:Int,b:Int=a,r:Int=17)=GradientDrawable(GradientDrawable.Orientation.TL_BR,intArrayOf(a,b)).apply{
        cornerRadius=dp(r).toFloat();setStroke(dp(1),Color.argb(24,186,210,255))
    }
    private fun col()=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
    private fun row()=LinearLayout(this).apply{gravity=Gravity.CENTER_VERTICAL}
    private fun <T:View> put(parent:LinearLayout,v:T,gap:Int=9):T{
        parent.addView(v,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(gap)})
        return v
    }
    private fun slab()=put(body,col(),12).apply{
        setPadding(dp(15),dp(9),dp(15),dp(16));background=shape(card,Color.rgb(15,23,45))
    }
    private fun label(parent:LinearLayout,s:String,size:Int=15,c:Int=muted,bold:Boolean=false)=put(parent,TextView(this).apply{
        text=s;textSize=size.toFloat();setTextColor(c);setLineSpacing(dp(2).toFloat(),1f)
        if(bold)typeface=Typeface.DEFAULT_BOLD
    },6)
    private fun button(s:String,lit:Boolean=false,action:()->Unit)=Button(this).apply{
        text=s;textSize=15f;isAllCaps=false;minHeight=dp(48);setTextColor(ink)
        setPadding(dp(9),dp(8),dp(9),dp(8));typeface=Typeface.DEFAULT_BOLD
        background=if(lit)shape(violet,blue) else shape(Color.rgb(32,44,78))
        setOnClickListener{v->
            v.animate().cancel();v.alpha=.66f;v.animate().alpha(1f).setDuration(170).start()
            action()
        }
    }
    private fun field(parent:LinearLayout,h:String,kind:Int,limit:Int,multi:Boolean=false)=put(parent,EditText(this).apply{
        inputType=kind;setSingleLine(!multi)
        if(multi){minLines=2;maxLines=4;gravity=Gravity.TOP or Gravity.START}
        filters=arrayOf(InputFilter.LengthFilter(limit));isSaveEnabled=false
        textSize=17f;hint=h;setHintTextColor(muted);setTextColor(ink)
        background=shape(night,night,13);setPadding(dp(13),dp(12),dp(13),dp(12))
    })
    private fun tabs(parent:LinearLayout,titles:List<String>,index:Int,select:(Int)->Unit){
        val r=put(parent,row())
        titles.forEachIndexed{i,s->
            val b=button(s,i==index){
                for(j in 0 until r.childCount)r.getChildAt(j).background=if(j==i)shape(violet,blue) else shape(card)
                select(i)
            }.apply{
                setPadding(dp(2),dp(7),dp(2),dp(7))
                setAutoSizeTextTypeUniformWithConfiguration(11,15,1,android.util.TypedValue.COMPLEX_UNIT_SP)
            }
            r.addView(b,LinearLayout.LayoutParams(0,dp(47),1f).apply{if(i>0)marginStart=dp(5)})
        }
    }
    private fun pop(text:String)=Toast.makeText(this,text,Toast.LENGTH_LONG).show()
    override fun onCreate(saved:Bundle?){
        super.onCreate(saved)
        val page=ScrollView(this).apply{
            isFillViewport=true;background=GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,intArrayOf(Color.rgb(19,22,54),night))
        }
        page.setOnApplyWindowInsetsListener{v,i->
            @Suppress("DEPRECATION")
            v.setPadding(i.systemWindowInsetLeft,i.systemWindowInsetTop,i.systemWindowInsetRight,i.systemWindowInsetBottom)
            i
        }
        body=col().apply{setPadding(dp(16),dp(12),dp(16),dp(28))}
        page.addView(body);setContentView(page)
        val current=RoomService.active
        if(current==null)setup() else open(current)
    }
    private fun header(mainText:String,sub:String){
        body.removeAllViews()
        val hero=put(body,row(),2).apply{
            setPadding(dp(17),dp(13),dp(12),dp(18))
            background=shape(Color.rgb(61,42,142),Color.rgb(11,67,102),23)
        }
        val left=col()
        hero.addView(left,LinearLayout.LayoutParams(0,-2,1f))
        label(left,"PAIGHAAM-E-ARSAL",12,mint,true).letterSpacing=.09f
        label(left,mainText,23,ink,true)
        detail=label(left,sub,14,ink)
        hero.addView(SignalBanner(this),LinearLayout.LayoutParams(dp(94),dp(80)))
        hero.alpha=0f;hero.animate().alpha(1f).setDuration(270).start()
        (body.parent as ScrollView).scrollTo(0,0)
    }
    private lateinit var localOnly:CheckBox
    private lateinit var asHotspot:CheckBox
    private lateinit var mapView:LiveMap
    private lateinit var mapList:TextView
    private lateinit var chart:SignalPlot
    private lateinit var highlighted:TextView
    private lateinit var chartName:Button
    private lateinit var trace:TextView
    private lateinit var summary:TextView
    private lateinit var selectedPoint:TextView
    private var channel="wifi"
    private var windowIndex=0
    private fun mapPanel(room:RoomService){
        val panel=slab()
        label(panel,"Room map",18,ink,true)
        val legend=put(panel,row())
        for((title,tone) in listOf(" Wi-Fi  " to mint," Bluetooth  " to Color.rgb(103,181,255)," Internet" to Color.rgb(183,145,255))){
            legend.addView(TextView(this).apply{text="●"+title;textSize=13f;setTextColor(tone)})
        }
        mapView=put(panel,LiveMap(this))
        label(panel,"Tap a device to write to it. Lines show recent reports. Dashed links use the internet relay.",13)
        mapList=label(slab(),"",14)
        put(body,button("Refresh map",true){room.refresh()})
    }
    private fun updateMap(room:RoomService){
        val data=room.map()
        mapView.update(data){id->
            if(room.options().any{it.id==id}){
                selected=id;via="Automatic";tab=0;open(room)
            }else pop("Waiting for a fresh path to this device")
        }
        val links=data.links.joinToString("\n\n"){edge->
            data.labels.getValue(edge.a)+" → "+data.labels.getValue(edge.b)+"\n"+edge.kind+
                (if(edge.weight>0)" · weight "+edge.weight else "")
        }.ifEmpty{"No recent links. Join the room on a second device."}
        val text=links+data.offline.entries.joinToString(""){(id,why)->"\n\n× "+data.labels[id]+" · "+why}
        if(mapList.text.toString()!=text)mapList.text=text
    }

    private fun signalPanel(room:RoomService){
        val box=slab()
        label(box,"Signal history",18,ink,true)
        chartName=put(box,button("Choose signal"){
            val channels=room.monitor.channels()
            AlertDialog.Builder(this).setTitle("Signal or connection")
                .setItems(channels.map{it.title}.toTypedArray()){_,i->
                    channel=channels[i].id;selectedPoint.text="Tap the line to inspect a reading";showSignals(room)
                }.show()
        })
        highlighted=label(box,"Reading radios…",19,mint,true)
        trace=label(box,"",14)
        tabs(box,listOf("1 min","5 min","15 min"),windowIndex){
            windowIndex=it;selectedPoint.text="Tap the line to inspect a reading";showSignals(room)
        }
        chart=put(box,SignalPlot(this)).apply{layoutParams.height=dp(204)}
        selectedPoint=label(box,"Tap the line to inspect a reading",13,ink)
        label(box,"Red means down. A gap means no reading. A less negative dBm value is stronger. Lower relay delay is better.",13)
        val stats=slab()
        label(stats,"All connections",16,ink,true)
        summary=label(stats,"",14)
        label(stats,"The hotspot option labels the Wi-Fi network you joined. A phone hosting a hotspot has no signal reading to itself. Mobile data shows the modem’s latest reading when available.",13)
    }
    private fun showSignals(room:RoomService){
        val list=room.monitor.channels()
        if(list.isEmpty())return
        val current=list.find{it.id==channel}?:list.first()
        val point=current.points.last()
        chartName.text=current.title+"   ▾"
        highlighted.text=point.value?.let{it.toString()+" "+current.unit}?:if(point.down)"Down" else "—"
        highlighted.setTextColor(if(point.down)coral else mint)
        val window=listOf(1,5,15)[windowIndex]
        val subset=current.points.filter{it.time>=point.time-window*60000L}
        val samples=subset.mapNotNull{it.value}
        trace.text=point.state+"\n"+(if(samples.isEmpty())"Waiting for a measurement"
            else "Min "+samples.minOrNull()+"  ·  Max "+samples.maxOrNull()+"  ·  "+samples.size+" samples")
        chart.update(current,window){if(selectedPoint.text.toString()!=it)selectedPoint.text=it}
        val text=list.joinToString("\n\n"){
            val s=it.points.last()
            it.title+"   "+(s.value?.let{n->n.toString()+" "+it.unit}?:"—")+"\n"+s.state
        }
        if(summary.text.toString()!=text)summary.text=text
    }


    private fun setup(){
        visibleRoom=null;joining=0L;tab=0;selected="";draft="";via="Automatic"
        header("Join a room","One code for all your devices")
        val form=slab()
        label(form,"Device name",15,ink,true)
        deviceName=field(form,"Choose a unique name",InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS,24)
        deviceName.setText(prefs.getString("name","").orEmpty().ifBlank{Build.MODEL.take(17)+" "+me.takeLast(4)})
        label(form,"Room code",15,ink,true)
        code=field(form,"Eight digits",InputType.TYPE_CLASS_NUMBER,8)
        code.letterSpacing=.12f
        fun generate(){code.setText((SecureRandom().nextInt(90000000)+10000000).toString())}
        if(roomCode.isEmpty())generate() else code.setText(roomCode)
        put(form,button("Generate a new code"){generate()})
        label(form,"Use the same code on all devices. The device that makes it has no special role.",14)
        label(form,"Connection",15,ink,true)
        tabs(form,choices,mode){mode=it}
        asHotspot=put(form,CheckBox(this).apply{
            text="My Wi-Fi is a phone hotspot";textSize=15f;setTextColor(ink)
        })
        label(form,"Labels the connected Wi-Fi reading. This does not turn on a hotspot.",13)
        localOnly=put(form,CheckBox(this).apply{
            text="Offline test · block internet relay";textSize=15f;setTextColor(mint)
        })
        online=put(form,CheckBox(this).apply{
            text="Internet relay · different networks";textSize=15f;setTextColor(ink)
        })
        label(form,"Online rooms need one shared key. Generate it once and share it privately with all devices.",14)
        put(form,button("Show or hide room key"){
            key.visibility=if(key.visibility==View.GONE)View.VISIBLE else View.GONE
        })
        key=field(form,"Shared key · 32 hex digits",InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD,32)
        key.visibility=View.GONE
        val generate=put(form,button("Generate and copy key"){
            val secret=ByteArray(16).also{SecureRandom().nextBytes(it)}.joinToString(""){"%02x".format(it)}
            key.setText(secret)
            val clip=android.content.ClipData.newPlainText("Room key",secret)
            if(Build.VERSION.SDK_INT>=33)clip.description.extras=PersistableBundle().apply{putBoolean("android.content.extra.IS_SENSITIVE",true)}
            getSystemService(android.content.ClipboardManager::class.java).setPrimaryClip(clip)
            pop("Key copied. Share only with the intended devices.")
        })
        generate.visibility=View.GONE
        online.setOnCheckedChangeListener{_,on->
            key.visibility=View.VISIBLE
            generate.visibility=if(on)View.VISIBLE else View.GONE
        }
        localOnly.setOnCheckedChangeListener{_,on->
            if(on)online.isChecked=false
            online.isEnabled=!on
        }
        join=put(body,button("Join room",true){startRoom()})
        label(body,"Leave room to stop listening. Saved drafts resume when you rejoin with the same code and key.",14)
        put(body,button("Open original relay tools"){startActivity(Intent(this,MainActivity::class.java))})
        if(RoomService.errorMessage.isNotEmpty())label(body,RoomService.errorMessage,15,coral)
    }
    private fun permissions()=if(Build.VERSION.SDK_INT>=31)
        arrayOf(Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT,Manifest.permission.BLUETOOTH_ADVERTISE)
        else arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
    private fun startRoom(asked:Boolean=false){
        val pin=code.text.toString().trim()
        val chosen=deviceName.text.toString().trim()
        val secret=key.text.toString().trim()
        if(chosen.isBlank()||chosen.any{it.isISOControl()}){deviceName.error="Choose a valid name";return}
        if(!Regex("[0-9]{8}").matches(pin)){code.error="Enter all eight digits";return}
        if(online.isChecked && secret.isEmpty()){key.visibility=View.VISIBLE;key.error="Enter or generate the shared key";return}
        if(secret.isNotEmpty()&&!Regex("[a-fA-F0-9]{32}").matches(secret)){key.error="Enter 32 hex digits";return}
        val missing=if(mode==2)emptyList() else permissions().filter{checkSelfPermission(it)!=PackageManager.PERMISSION_GRANTED}
        if(!asked && missing.isNotEmpty()){requestPermissions(missing.toTypedArray(),10);return}
        if(missing.isNotEmpty() && mode==1){pop("Allow nearby devices access or choose Wi-Fi.");return}
        if(missing.isNotEmpty())pop("Bluetooth permission denied. Joining on Wi-Fi only.")
        prefs.edit().putString("name",chosen).apply()
        roomCode=pin
        try {
            RoomService.errorMessage=""
            startForegroundService(Intent(this,RoomService::class.java).apply{
                putExtra("offline",localOnly.isChecked);putExtra("hotspot",asHotspot.isChecked)
                putExtra("internet",online.isChecked && !localOnly.isChecked);putExtra("name",chosen);putExtra("me",me);putExtra("pin",pin);putExtra("key",secret)
                putExtra("mode",if(missing.isNotEmpty())2 else mode)
            })
            joining=SystemClock.elapsedRealtime();join.isEnabled=false;join.text="Joining…"
        }catch(e:Exception){pop(e.message?:"Cannot open room")}
    }
    override fun onRequestPermissionsResult(c:Int,p:Array<out String>,r:IntArray){
        super.onRequestPermissionsResult(c,p,r)
        if(c==10 && visibleRoom==null)startRoom(true)
    }
    private fun open(room:RoomService){
        visibleRoom=room;joining=0;roomCode=room.pin
        header(room.name,"Finding nearby devices…")
        tabs(body,listOf("Chat","Devices","Map","Signals","Log"),tab){i->
            if(i!=tab){
                if(tab==0)draft=compose.text.toString()
                tab=i;open(room)
            }
        }
        seen=-1;roster="";draftKey="-"
        when(tab){
            0->chatPanel(room)
            1->devicePanel(room)
            2->mapPanel(room)
            3->signalPanel(room)
            else->log=label(slab(),"",14,ink).apply{setTextIsSelectable(true)}
        }
        put(body,button("Leave room"){
            AlertDialog.Builder(this).setTitle("Leave this room?")
                .setMessage("Delivery pauses. Drafts and recent received messages stay on this device for this room and key.")
                .setNegativeButton("Stay",null).setPositiveButton("Leave"){_,_->room.finishRoom();setup()}.show()
        }).setTextColor(coral)
        showState(room)
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED && !prefs.getBoolean("notice",false)){
            prefs.edit().putBoolean("notice",true).apply()
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),11)
        }
    }
    private fun select(room:RoomService){
        val peers=room.options()
        if(peers.isEmpty()){room.refresh();pop("No devices yet. Join on the other device or press Scan on Windows.");return}
        val options=peers.map{
            it.name+" · "+it.links.joinToString(" / ")+(if(it.name.endsWith(it.id.takeLast(4)))"" else " · "+it.id.takeLast(4))
        }
        AlertDialog.Builder(this).setTitle("Send to").setItems(options.toTypedArray()){_,i->
            selected=peers[i].id
            via="Automatic";showState(room)
        }.setNeutralButton("Refresh"){_,_->room.refresh();pop("Looking for nearby phones. Open the list again in a moment.")}.show()
    }
    private fun chatPanel(room:RoomService){
        val panel=slab()
        put(panel,button("Voice calls   ·   "+if(room.onlineEnabled)"Internet" else "Local Wi-Fi"){
            when{
                room.router.paused || room.router.collision->pop("Resume this phone and resolve any name conflict first.")
                room.mode==1 && !room.onlineEnabled->pop("Voice needs Wi-Fi or internet. Rejoin with Automatic.")
                else->startActivity(Intent(this,VoiceActivity::class.java))
            }
        })
        label(panel,"Open Voice calls on both devices to call or receive.",13)
        label(panel,"Send to",14,mint,true)
        target=put(panel,button("Choose recipient"){select(room)})
        route=put(panel,button("Automatic"){
            val radios=if(!room.onlineEnabled)choices else choices+"Internet"
            AlertDialog.Builder(this).setTitle("Send this message over").setItems(radios.toTypedArray()){_,i->
                via=radios[i];showState(room)
            }.show()
        })
        status=label(panel,"",14)
        compose=field(panel,"Write a message…",InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE,240,true)
        compose.setText(draft)
        send=put(panel,button("Send",true){
            try{
                if(selected.isEmpty())select(room)
                else{
                    room.send(selected,compose.text.toString().trim(),via)
                    compose.setText("");draft="";showState(room)
                }
            }catch(e:Exception){pop(e.message?:"Cannot send")}
        })
        drafts=put(body,col())
        val box=slab()
        label(box,"Room messages",16,ink,true)
        chat=put(box,col())
    }
    private fun devicePanel(room:RoomService){
        network=label(slab(),"",15,ink)
        devices=put(body,col())
        put(body,button("Refresh nearby phones",true){room.refresh();pop("Looking for phones in this room")})
        pause=put(body,button("Pause this phone"){
            room.router.paused=!room.router.paused
            room.log(if(room.router.paused)"Paused on this phone" else "Resumed on this phone")
            showState(room)
        })
        put(body,button("Show room code"){
            AlertDialog.Builder(this).setTitle("Room code").setMessage(room.pin).setPositiveButton("Done",null).show()
        })
        label(body,"Tap a device to message it. Via indicates a nearby phone will forward the message.",14)
    }
    private fun showState(room:RoomService){
        val peers=room.devices()
        val router=room.router
        val age=(System.currentTimeMillis()-router.lastLaptop).coerceAtLeast(0)/1000
        val pc=when{
            router.lastLaptop==0L && peers.any{room.isDesktop(it.id)}->"Laptop reachable over internet"
            router.lastLaptop==0L->"No local laptop scan yet"
            age>45->"Last laptop contact "+age+"s ago"
            else->router.laptop+" · "+router.viaLaptop+" · "+age+"s ago"
        }
        detail.text=(if(room.offlineTest)"OFFLINE TEST · Relay blocked\n" else "")+when{
            router.collision->"Name already exists. Leave and rename this device."
            router.paused->"Paused · Resume in Devices"
            peers.any{it.name.equals(room.name,true)}->"Duplicate name nearby. Rename one phone."
            else->peers.size.toString()+" reachable · "+room.mail.queued().size+" drafts\n"+pc
        }
        if(tab==1){
            network.text="Bluetooth   "+room.radioState+"\nWi-Fi   "+room.wifiState+"\nInternet   "+room.internetState+"\n"+pc
            pause.text=if(router.paused)"Resume this phone" else "Pause this phone"
            val snapshot=room.options().map{it to room.deviceNote(it.id)}
            if(roster!=snapshot.toString()){
                roster=snapshot.toString();devices.removeAllViews()
                if(peers.isEmpty())label(devices,"Looking for peers. Check the code, key and connection on both devices.")
                for((d,note) in snapshot)put(devices,button((if(d.links.any{it.startsWith("Offline")})"× " else "")+d.name+(if(d.name.endsWith(d.id.takeLast(4)))"" else " · "+d.id.takeLast(4))+"\n"+d.links.joinToString(" / ")+(if(note.isBlank())"" else "\n"+note)){
                    selected=d.id;via="Automatic";tab=0;open(room)
                })
            }
            return
        }
        if(tab==2){updateMap(room);return}
        if(tab==3){showSignals(room);return}
        if(tab==4){val entries=room.events();if(log.text.toString()!=entries)log.text=entries;return}
        val laptop=room.isDesktop(selected)
        val other=room.options().find{it.id==selected}
        target.text=when{
            selected.isEmpty()->"Choose a phone or laptop   ▾"
            else->(other?.name?:"Unavailable")+(if(other?.name?.endsWith(selected.takeLast(4))==true)"" else " · "+selected.takeLast(4))+"   ▾"
        }
        route.visibility=if(other==null)View.GONE else View.VISIBLE
        route.text="Connection · $via   ▾"
        val linkOk=other!=null && room.reachable(selected,via)
        status.text=when{
            router.collision->"Choose a different name before sending."
            router.paused->"Drafts wait until you resume in Devices."
            selected==""->"Choose a recipient. Phones can send directly, even without a laptop."
            other==null->"Recipient offline. Save a draft to retry later."
            !linkOk->"No matching route. A saved draft will retry automatically."
            laptop && via!="Internet"->other.links.joinToString(" / ")+" · Keep Auto-refresh on for local pickup."
            else->other.links.joinToString(" / ")
        }
        send.isEnabled=!router.collision
        send.alpha=if(send.isEnabled)1f else .6f
        send.text=when{
            selected==""->"Choose recipient"
            !linkOk || router.paused->"Save draft & retry"
            else->"Send message"
        }
        val queued=room.mail.queued()
        val stamp=queued.joinToString{it.mid}+room.outboxState+room.internetState
        if(stamp!=draftKey){
            draftKey=stamp;drafts.removeAllViews()
            if(room.internetState!="Off")label(drafts,"Internet · "+room.internetState,14)
            if(room.outboxState.isNotEmpty())label(drafts,room.outboxState,14,mint)
            if(queued.isNotEmpty()){
                label(drafts,"Saved drafts · automatic retry",16,ink,true)
                for(d in queued){
                    val item=put(drafts,col()).apply{background=shape(card);setPadding(dp(12),dp(6),dp(12),dp(12))}
                    label(item,d.name+" · "+d.via+" · "+d.mid.takeLast(6),13,mint,true)
                    label(item,room.draftText(d),16,ink)
                    if(d.to=="A")put(item,button("Choose a laptop for this older draft"){
                        val laptops=room.devices().filter{room.isDesktop(it.id)}
                        if(laptops.isEmpty())pop("Scan with the updated desktop first.")
                        else AlertDialog.Builder(this).setTitle("Send this draft to")
                            .setItems(laptops.map{it.name+" · "+it.id.takeLast(4)}.toTypedArray()){_,index->
                                runCatching{room.assignLaptop(d,laptops[index].id)}.onFailure{pop("Cannot reassign this draft")}
                                showState(room)
                            }.show()
                    })
                    put(item,button("Stop retries"){
                        AlertDialog.Builder(this).setTitle("Remove this draft?")
                            .setMessage("Messages already in transit could still arrive.")
                            .setNegativeButton("Keep",null).setPositiveButton("Remove"){_,_->room.cancel(d);showState(room)}.show()
                    })
                }
            }
        }
        if(seen!=room.version){
            val initial=seen<0;seen=room.version
            val history=room.history()
            chat.removeAllViews()
            if(history.isEmpty())label(chat,"Incoming messages and receipts will appear here.")
            for((i,line) in history.asReversed().withIndex()){
                val block=put(chat,col(),7).apply{
                    background=if(line.own)shape(Color.rgb(61,57,148),Color.rgb(38,69,141)) else shape(Color.rgb(14,66,76))
                    setPadding(dp(11),dp(4),dp(11),dp(11))
                }
                (block.layoutParams as LinearLayout.LayoutParams).apply{
                    if(line.own)marginStart=dp(22) else marginEnd=dp(22)
                }
                label(block,line.title+" · "+line.time,12,if(line.own)ink else mint,true)
                label(block,line.body,16,ink).setTextIsSelectable(true)
                if(line.detail.isNotEmpty())label(block,line.detail,13,ink).setTextIsSelectable(true)
                if(i==0){
                    if(!initial && !line.own)pop("New message · "+line.title)
                    block.alpha=.1f;block.translationY=dp(8).toFloat()
                    block.animate().alpha(1f).translationY(0f).setDuration(230).start()
                }
            }
        }
    }
    private val poll=object:Runnable{
        override fun run(){
            val room=RoomService.active
            if(room!=visibleRoom){
                if(room==null)setup() else open(room)
            }else if(room!=null)showState(room)
            else if(joining>0 && SystemClock.elapsedRealtime()-joining>5000){
                join.text="Join room";join.isEnabled=true;joining=0
                pop(RoomService.errorMessage.ifEmpty{"Room did not start. Try joining again."})
            }
            main.postDelayed(this,if(joining>0)200 else 1000)
        }
    }
    override fun onStart(){super.onStart();main.post(poll)}
    override fun onStop(){main.removeCallbacks(poll);super.onStop()}
}
