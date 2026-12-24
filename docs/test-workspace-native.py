"""Run with Kotlin/JVM. Android prefs are simulated, filesystem is real."""
from pathlib import Path
import tempfile, subprocess, os
src=Path("app/src/main/java/com/appartman/app/WorkspaceManager.kt").read_text()
code=src[src.index("class WorkspaceManager"):src.index("    /** AES-256")]+src[src.index("    private fun identityKey"):]
with tempfile.TemporaryDirectory() as td:
    p=Path(td)/'Test.kt'
    p.write_text('''import java.io.File
import java.security.MessageDigest
class Context(val filesDir:File){
 val applicationContext get()=this
 val prefs=Prefs()
 fun getSharedPreferences(s:String,i:Int)=prefs
 companion object {const val MODE_PRIVATE=0}
}
class Prefs {
 val data=mutableMapOf<String,Any>()
 fun edit()=this
 fun putBoolean(k:String,v:Boolean)=also{data[k]=v}
 fun getBoolean(k:String,d:Boolean)=data[k] as? Boolean ?:d
 fun putString(k:String,v:String)=also{data[k]=v}
 fun getString(k:String,d:String?)=data[k] as? String ?:d
 fun remove(k:String)=also{data.remove(k)}
 fun contains(k:String)=data.containsKey(k)
 fun commit()=true
 fun apply(){}
}
'''+code+'''
fun main(){
 fun id()=java.util.UUID.randomUUID().toString()
 val c=Context(File("."))
 val w=WorkspaceManager(c)
 val i=id();val u=id();val b=id();val f=id();val n="YAPI-0001"
 val guest=w.activateGuest(i,n)
 val doc=File(guest.documents,"receipt")
 doc.writeText("original")
 check(w.prepareGuestBinding(i,u,b,n,f))
 val restarted=WorkspaceManager(c)
 val account=restarted.activateVerifiedAccount(u,b,n,true)
 check(account.root==guest.root && restarted.storageIdentity(account.identity)==guest.identity)
 check(doc.readText()=="original")
 check(runCatching{restarted.activateGuest(i,n)}.isFailure)
 check(restarted.activateGuest(i,"YAPI-0002").root.walk().none{it.name=="receipt"})
 check(restarted.activateVerifiedAccount(id(),b,n,true).root!=guest.root)
 check(restarted.activateVerifiedAccount(u,b,n,true).root==guest.root)
 check(c.filesDir.walk().count{it.name=="receipt"}==1)
 println("PASS native workspace, existing documents, restart, isolation and no duplicates")
}
''')
    compiler=os.environ.get("KOTLIN_LIB")
    if compiler:
        subprocess.run(['java','-cp',compiler+'/*','org.jetbrains.kotlin.cli.jvm.K2JVMCompiler','-no-reflect','-no-stdlib','-classpath',compiler+'/kotlin-stdlib.jar',str(p),'-d','test.jar'],cwd=td,check=True)
        subprocess.run(['java','-cp','test.jar:'+compiler+'/kotlin-stdlib.jar','TestKt'],cwd=td,check=True)
    else:
        subprocess.run(['kotlinc',str(p),'-include-runtime','-d','test.jar'],cwd=td,check=True)
        subprocess.run(['java','-jar','test.jar'],cwd=td,check=True)
