package edu.paighaam

import android.content.Context
import android.graphics.*
import android.view.MotionEvent
import android.view.View
import java.text.SimpleDateFormat
import java.util.*
import kotlin.math.*

private val white=Color.rgb(236,244,255)
private val secondary=Color.rgb(165,187,224)
private val cyan=Color.rgb(66,237,208)
private val purple=Color.rgb(183,145,255)
private val blueLine=Color.rgb(103,181,255)
private val redLine=Color.rgb(255,117,145)
private val gridLine=Color.argb(42,160,190,255)

private fun tickLabel(ms:Long,seconds:Boolean=false)=SimpleDateFormat(
    if(seconds)"HH:mm:ss" else "HH:mm",Locale.getDefault()).format(Date(ms))

class SignalPlot(context:Context):View(context){
    private val pen=Paint(Paint.ANTI_ALIAS_FLAG)
    private val scale=resources.displayMetrics.density
    private var series:Channel?=null
    private var minutes=5
    private var cursor=-1f
    private var peek:((String)->Unit)?=null
    fun update(s:Channel,window:Int,inspect:(String)->Unit){
        if(series?.id!=s.id || window!=minutes)cursor=-1f
        series=s;minutes=window;peek=inspect
        contentDescription=s.title+" · "+s.points.lastOrNull()?.state
        invalidate()
    }
    override fun onTouchEvent(event:MotionEvent):Boolean{
        if(event.action==MotionEvent.ACTION_DOWN || event.action==MotionEvent.ACTION_MOVE){
            cursor=event.x/scale
            invalidate()
        }
        if(event.action==MotionEvent.ACTION_UP)performClick()
        return true
    }
    override fun performClick():Boolean{super.performClick();return true}
    override fun onDraw(c:Canvas){
        val ch=series?:return
        val end=maxOf(ch.points.lastOrNull()?.time?:return,System.currentTimeMillis())
        val start=end-minutes*60000L
        val data=ch.points.filter{it.time>=start}
        val left=37f;val right=width/scale-9f;val top=16f;val bottom=height/scale-40f
        val min=if(ch.unit=="dBm")if(ch.id=="cell")-150 else -130 else 0
        val max=when(ch.unit){"dBm"->-10;"ms"->maxOf(100,(data.mapNotNull{it.value}.maxOrNull()?:50)+20);else->4}
        val color=when(ch.id){"wifi"->cyan;"cell"->purple;"internet"->Color.rgb(255,196,107);else->blueLine}
        c.scale(scale,scale)
        fun x(t:Long)=left+(right-left)*((t-start).toFloat()/(end-start))
        fun y(v:Int)=bottom-(bottom-top)*(v-min).toFloat()/(max-min)
        pen.textSize=10f;pen.strokeWidth=1f;pen.style=Paint.Style.FILL
        for(i in 0..4){
            val v=min+(max-min)*i/4
            pen.color=gridLine;c.drawLine(left,y(v),right,y(v),pen)
            pen.color=secondary;pen.textAlign=Paint.Align.RIGHT
            c.drawText(v.toString(),left-5,y(v)+3,pen)
        }
        val interval=if(minutes==1)15000L else 60000L
        for(i in 0..(minutes*60000L/interval).toInt()){
            val t=start+interval*i
            pen.color=gridLine;c.drawLine(x(t),top,x(t),bottom,pen)
            if(i%(if(minutes==15)5 else if(minutes==5)2 else 1)==0 || t==end){
                pen.textAlign=if(t==end)Paint.Align.RIGHT else if(i==0)Paint.Align.LEFT else Paint.Align.CENTER
                pen.color=secondary
                c.drawText(if(t==end)"Now" else tickLabel(t,minutes==1),x(t),bottom+32,pen)
            }
        }
        var last:Sample?=null
        for(p in data){
            val prev=last
            val v=p.value
            val px=x(p.time)
            val contiguous=prev!=null && p.time-prev.time in 0..(if(ch.id.startsWith("ap:"))55000 else 8000)
            pen.color=when{p.down->redLine;v==null->gridLine;else->color}
            c.drawRect(if(contiguous)x(prev!!.time) else px-1,bottom+8,px+1,bottom+13,pen)
            if(v!=null){
                val py=y(v)
                val before=prev?.value
                if(contiguous && before!=null){
                    pen.strokeWidth=5f;pen.alpha=42;c.drawLine(x(prev.time),y(before),px,py,pen)
                    pen.strokeWidth=1.7f;pen.alpha=255;c.drawLine(x(prev.time),y(before),px,py,pen)
                }
                if(p==data.last()){
                    pen.alpha=62;c.drawCircle(px,py,7f,pen)
                    pen.alpha=255;c.drawCircle(px,py,3.2f,pen)
                }else c.drawCircle(px,py,1.3f,pen)
            }
            last=p
        }
        if(data.none{it.value!=null}){
            pen.textSize=12f;pen.color=secondary;pen.textAlign=Paint.Align.CENTER
            c.drawText("No readings in this interval",(left+right)/2,(top+bottom)/2,pen)
        }
        if(cursor>=0){
            val sample=data.minByOrNull{abs(x(it.time)-cursor)}?:return
            val px=x(sample.time)
            pen.color=white;pen.strokeWidth=1f;c.drawLine(px,top,px,bottom,pen)
            sample.value?.let{c.drawCircle(px,y(it),4f,pen)}
            val value=sample.value?.let{it.toString()+" "+ch.unit}?: "—"
            val message=tickLabel(sample.time,true)+" · "+value+" · "+sample.state
            post{peek?.invoke(message)}
        }
    }
}

class LiveMap(context:Context):View(context){
    private val scale=resources.displayMetrics.density
    private val pen=Paint(Paint.ANTI_ALIAS_FLAG)
    private var graph:MapData?=null
    private var pick:((String)->Unit)?=null
    private val centers=mutableMapOf<String,PointF>()
    fun update(data:MapData,select:(String)->Unit){
        if(graph==data)return
        graph=data;pick=select
        val rows=(data.labels.size-1+2)/3
        layoutParams=layoutParams.apply{height=((max(1,rows)*106+110)*scale).toInt()}
        contentDescription=data.links.joinToString{data.labels[it.a]+" to "+data.labels[it.b]+" via "+it.kind}
        invalidate()
    }
    override fun performClick():Boolean{super.performClick();return true}
    override fun onTouchEvent(event:MotionEvent):Boolean{
        if(event.action==MotionEvent.ACTION_UP){
            performClick()
            centers.entries.firstOrNull{abs(it.value.x-event.x/scale)<38 && abs(it.value.y-event.y/scale)<38}
                ?.key?.takeIf{it!=graph?.me}?.let{pick?.invoke(it)}
        }
        return true
    }
    override fun onDraw(c:Canvas){
        val data=graph?:return
        c.scale(scale,scale)
        val w=width/scale
        val peers=data.labels.keys.filter{it!=data.me}
        centers.clear();centers[data.me]=PointF(w/2,37f)
        for((i,id) in peers.withIndex()){
            val count=min(3,peers.size-(i/3)*3)
            centers[id]=PointF(w*(i%3+.5f)/count,141f+(i/3)*106f)
        }
        pen.color=gridLine
        for(i in 1..(w/16).toInt())for(j in 1..(height/scale/16).toInt())c.drawCircle(i*16f,j*16f,.8f,pen)
        val groups=data.links.groupBy{listOf(it.a,it.b).sorted()}
        for((pair,links) in groups){
            val a=centers[pair[0]]?:continue
            val b=centers[pair[1]]?:continue
            val kinds=links.map{it.kind}.distinct()
            kinds.forEachIndexed{i,kind->
                val color=when(kind){"Bluetooth"->blueLine;"Internet"->purple;else->cyan}
                val bend=(i-(kinds.size-1)*.5f)*32f
                val path=Path().apply{
                    moveTo(a.x,a.y)
                    quadTo((a.x+b.x)/2+if(a.y!=b.y)bend else 0f,(a.y+b.y)/2+if(a.y==b.y)-64+bend else 0f,b.x,b.y)
                }
                pen.style=Paint.Style.STROKE;pen.strokeWidth=1.6f;pen.color=color
                pen.pathEffect=if(kind=="Internet")DashPathEffect(floatArrayOf(5f,5f),0f) else null
                c.drawPath(path,pen)
                pen.pathEffect=null;pen.style=Paint.Style.FILL
            }
        }
        pen.textAlign=Paint.Align.CENTER
        for((id,pt) in centers){
            val shade=when(id){data.me->cyan;in data.offline.keys->redLine;else->blueLine}
            pen.color=shade;pen.alpha=35;c.drawCircle(pt.x,pt.y,23f,pen)
            pen.color=shade;c.drawCircle(pt.x,pt.y,17f,pen)
            pen.color=Color.rgb(14,24,50);c.drawCircle(pt.x,pt.y,15.5f,pen)
            pen.textSize=12f;pen.isFakeBoldText=true;pen.color=shade
            c.drawText(if(id==data.me)"You" else id.takeLast(4),pt.x,pt.y+4,pen)
            val name=(if(id in data.offline)"× " else "")+data.labels.getValue(id)
            pen.textSize=11f
            val n=pen.breakText(name,true,w/3-15,null)
            val title=if(n==name.length)name else name.take(n)+"…"
            pen.color=Color.rgb(12,21,44)
            c.drawRoundRect(pt.x-w/6+3,pt.y+21,pt.x+w/6-3,pt.y+40,6f,6f,pen)
            pen.color=white;c.drawText(title,pt.x,pt.y+34,pen)
        }
        if(peers.isEmpty()){
            pen.color=secondary;pen.textSize=13f
            c.drawText("Waiting for another device",w/2,146f,pen)
        }
    }
}
