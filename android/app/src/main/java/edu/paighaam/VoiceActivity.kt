package edu.paighaam

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.*
import android.os.*
import android.webkit.*
import android.view.WindowManager
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.concurrent.Executors

// Foreground calls only. The sole WebView origin serves three immutable APK
// assets. The bridge has no arbitrary network, file or navigation methods.
class VoiceActivity:Activity(){
    private val origin="https://appassets.androidplatform.net"
    private lateinit var room:RoomService
    private lateinit var session:VoiceLan
    private lateinit var page:WebView
    private lateinit var audio:AudioManager
    private val worker=Executors.newSingleThreadExecutor()
    private var pending:PermissionRequest?=null
    private var routing=false
    private var savedMode=0
    private var savedSpeaker=false
    private var focus:AudioFocusRequest?=null
    @Volatile private var stopped=false

    private fun valid()=!stopped && room===RoomService.active && session===room.calls &&
        !room.router.paused && !room.router.collision
    private val watch=object:Runnable{
        override fun run(){
            if(!valid()){finish();return}
            page.postDelayed(this,1000)
        }
    }
    private inner class Bridge{
        @JavascriptInterface fun config():String=JSONObject()
            .put("me",room.me).put("name",room.name).put("seed",room.voiceSeed())
            .put("online",room.onlineEnabled).toString()

        @JavascriptInterface fun exchange(payload:String){
            if(!valid()||payload.length>VOICE_LIMIT)return
            runCatching{worker.execute{
                val answer=runCatching{
                    val data=JSONObject(payload)
                    require(data.getString("me")==room.me)
                    room.voiceSync(data,session).toString()
                }.getOrNull()
                runOnUiThread{
                    if(valid()){
                        // A remote response is data, never JavaScript source.
                        val value=if(answer==null)"null" else "JSON.parse("+JSONObject.quote(answer)+")"
                        page.evaluateJavascript("window.voiceReply($value)",null)
                    }
                }
            }}
        }
        @JavascriptInterface fun leave(){runOnUiThread{finish()}}
        @JavascriptInterface fun route(live:Boolean,speaker:Boolean){
            runOnUiThread{if(valid())setRoute(live,speaker)}
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        room=RoomService.active?:run{finish();return}
        session=VoiceLan(room.me)
        room.calls?.close()
        room.calls=session
        audio=getSystemService(AudioManager::class.java)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        page=WebView(this)
        page.setBackgroundColor(Color.rgb(8,14,32))
        page.setOnApplyWindowInsetsListener{v,i->
            @Suppress("DEPRECATION")
            v.setPadding(i.systemWindowInsetLeft,i.systemWindowInsetTop,i.systemWindowInsetRight,i.systemWindowInsetBottom)
            i
        }
        setContentView(page)
        page.settings.apply{
            javaScriptEnabled=true
            allowFileAccess=false
            allowContentAccess=false
            mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture=false
            cacheMode=WebSettings.LOAD_NO_CACHE
        }
        page.webViewClient=object:WebViewClient(){
            override fun shouldOverrideUrlLoading(view:WebView,request:WebResourceRequest)=true
            override fun shouldInterceptRequest(view:WebView,request:WebResourceRequest):WebResourceResponse{
                val mime=when(request.url.toString()){
                    "$origin/index.html"->"text/html"
                    "$origin/voice.js"->"text/javascript"
                    "$origin/voice.css"->"text/css"
                    else->return WebResourceResponse("text/plain","utf-8",403,"Blocked",emptyMap(),ByteArrayInputStream(ByteArray(0)))
                }
                return WebResourceResponse(mime,"utf-8",assets.open(request.url.lastPathSegment!!))
            }
        }
        page.webChromeClient=object:WebChromeClient(){
            override fun onPermissionRequest(request:PermissionRequest){
                if(!valid() || request.origin.toString().trimEnd('/')!=origin || pending!=null ||
                   !request.resources.contentEquals(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))){
                    request.deny();return
                }
                if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                else{
                    pending=request
                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO),42)
                }
            }
            override fun onPermissionRequestCanceled(request:PermissionRequest){if(pending===request)pending=null}
        }
        page.addJavascriptInterface(Bridge(),"CallBridge")
        page.loadUrl("$origin/index.html")
        page.post(watch)
    }
    override fun onRequestPermissionsResult(code:Int,p:Array<out String>,r:IntArray){
        super.onRequestPermissionsResult(code,p,r)
        if(code==42){
            val request=pending?:return
            pending=null
            if(valid() && r.firstOrNull()==PackageManager.PERMISSION_GRANTED)
                request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
            else request.deny()
        }
    }

    @Suppress("DEPRECATION")
    private fun setRoute(live:Boolean,speaker:Boolean){
        if(!live && !routing)return
        runCatching {
            if(live && !routing){
                savedMode=audio.mode
                savedSpeaker=audio.isSpeakerphoneOn
                routing=true
                volumeControlStream=AudioManager.STREAM_VOICE_CALL
                val attr=AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
                val req=AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                    .setAudioAttributes(attr).setOnAudioFocusChangeListener{change->
                        if(change==AudioManager.AUDIOFOCUS_LOSS && routing)finish()
                    }.build()
                focus=req
                audio.requestAudioFocus(req)
                audio.mode=AudioManager.MODE_IN_COMMUNICATION
            }
            if(Build.VERSION.SDK_INT>=31){
                if(!live)audio.clearCommunicationDevice()
                else{
                    val kind=if(speaker)AudioDeviceInfo.TYPE_BUILTIN_SPEAKER else AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
                    val selected=audio.availableCommunicationDevices.firstOrNull{it.type==kind}
                    if(selected!=null)audio.setCommunicationDevice(selected) else audio.clearCommunicationDevice()
                }
            }else audio.isSpeakerphoneOn=if(live)speaker else savedSpeaker
        }
        if(!live){
            routing=false
            runCatching{audio.mode=savedMode}
            focus?.let{runCatching{audio.abandonAudioFocusRequest(it)}}
            focus=null
        }
    }

    private fun release(){
        if(stopped||!::session.isInitialized)return
        stopped=true
        if(room.calls===session)room.calls=null
        session.close()
        worker.shutdownNow()
        pending?.deny();pending=null
        page.removeCallbacks(watch)
        page.removeJavascriptInterface("CallBridge")
        page.stopLoading()
        (page.parent as? android.view.ViewGroup)?.removeView(page)
        page.destroy()
        setRoute(false,false)
    }
    override fun onStop(){
        super.onStop()
        release()
        if(!isFinishing)finish()
    }
    override fun onDestroy(){release();super.onDestroy()}
}
