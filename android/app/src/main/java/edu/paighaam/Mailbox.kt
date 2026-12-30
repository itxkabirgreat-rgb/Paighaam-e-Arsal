package edu.paighaam

import org.json.JSONObject
import org.json.JSONArray

data class Draft(val mid:String,val to:String,val name:String,val via:String,val wire:String,val created:Long){
    fun json()=JSONObject().put("mid",mid).put("to",to).put("name",name).put("via",via)
        .put("wire",wire).put("created",created)
    companion object {
        fun parse(j:JSONObject)=Draft(j.getString("mid"),j.getString("to"),j.getString("name"),
            j.getString("via"),j.getString("wire"),j.getLong("created"))
    }
}

// Write before transport, remove only on receipt or explicit cancel. Use a separate store per room and key.
class Mailbox(initial:String,private val commit:(String)->Boolean){
    private var doc=JSONObject(initial)
    private fun save(next:JSONObject){
        check(commit(next.toString())){"Could not save draft. Check storage."}
        doc=next
    }
    private fun list(k:String):List<JSONObject>{
        val a=doc.optJSONArray(k)?:return emptyList()
        return (0 until a.length()).map{a.getJSONObject(it)}
    }
    private fun replace(k:String,items:List<JSONObject>):JSONObject{
        val a=JSONArray()
        items.forEach{a.put(it)}
        return JSONObject(doc.toString()).put(k,a)
    }
    @Synchronized fun queued()=list("out").map{Draft.parse(it)}
    @Synchronized fun schedule(d:Draft){
        val old=queued()
        require(old.size<60){"Drafts full. Remove an old draft first."}
        require(old.none{it.mid==d.mid})
        save(replace("out",list("out")+d.json()))
    }
    @Synchronized fun remove(mid:String,target:String):Boolean{
        val keep=queued().filterNot{it.mid==mid && it.to==target}
        if(keep.size==queued().size)return false
        save(replace("out",keep.map{it.json()}))
        return true
    }
    @Synchronized fun assignLegacy(updated:Draft){
        val current=queued()
        check(current.any{it.mid==updated.mid && it.to=="A" && it.wire==updated.wire})
        require(peerPattern.matches(updated.to))
        save(replace("out",current.map{(if(it.mid==updated.mid)updated else it).json()}))
    }
    @Synchronized fun finish(mid:String,target:String,path:String,at:Long):Draft?{
        val d=queued().find{it.mid==mid && it.to==target}?:return null
        val record=d.json().put("path",path).put("at",at)
        val next=replace("out",list("out").filterNot{it.getString("mid")==mid})
        val rows=JSONArray()
        (list("sent")+record).takeLast(60).forEach{rows.put(it)}
        save(next.put("sent",rows))
        return d
    }
    @Synchronized fun sent()=list("sent")
    @Synchronized fun accept(mid:String,wire:String,path:String):Boolean{
        val past=list("in")
        if(past.any{it.getString("mid")==mid})return false
        val row=JSONObject().put("mid",mid).put("wire",wire).put("path",path).put("at",System.currentTimeMillis())
        save(replace("in",(past+row).takeLast(512)))
        return true
    }
    @Synchronized fun history()=list("in").takeLast(30)
}
