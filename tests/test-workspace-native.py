"""Run with Kotlin/JVM. Android prefs are simulated, filesystem is real."""
from pathlib import Path
import tempfile, subprocess, os
src=Path("app/src/main/java/com/appartman/app/WorkspaceManager.kt").read_text()
code=src[src.index("class WorkspaceManager"):src.index("    /** AES-256")]+src[src.index("    private fun identityKey"):]
storage=Path("app/src/main/java/com/appartman/app/BackupManager.kt").read_text()
grant_check=storage[storage.index("    fun hasTreeUri()"):storage.index("    private fun treeUri()")]
storage=storage[storage.index("    fun backupDisplayPath"):storage.index("    private fun folder(")] + next(line for line in storage.splitlines() if line.startswith("    private fun digest("))
with tempfile.TemporaryDirectory() as td:
    p=Path(td)/'Test.kt'
    p.write_text('''import java.io.File
import java.security.MessageDigest
import java.security.KeyStore
class Context(val filesDir:File){
 val applicationContext get()=this
 val cacheDir=File(filesDir,"cache").apply{mkdirs()}
 val prefs=Prefs()
 val contentResolver=FakeResolver
 fun getSharedPreferences(s:String,i:Int)=prefs
 companion object {const val MODE_PRIVATE=0}
}
class Prefs {
 val data=mutableMapOf<String,Any>()
 val all get()=data
 fun edit()=this
 fun putBoolean(k:String,v:Boolean)=also{data[k]=v}
 fun getBoolean(k:String,d:Boolean)=data[k] as? Boolean ?:d
 fun putString(k:String,v:String)=also{data[k]=v}
 fun putStringSet(k:String,v:Set<String>)=also{data[k]=v}
 fun getStringSet(k:String,d:Set<String>?)=data[k] as? Set<String> ?:d
 fun getString(k:String,d:String?)=data[k] as? String ?:d
 fun remove(k:String)=also{data.remove(k)}
 fun contains(k:String)=data.containsKey(k)
 fun commit()=true
 fun apply(){}
}
object org { object json {
 class JSONArray(val values:List<JSONObject> = emptyList()) {
  fun length()=values.size
  fun getJSONObject(i:Int)=values[i]
 }
 class JSONObject(val values:Map<String,String>) { fun optString(k:String)=values[k] ?: "" }
}}
class DocumentFile(val uri:File){
 val name get()=uri.name
 val isDirectory get()=uri.isDirectory
 val isFile get()=uri.isFile
 fun listFiles()=uri.listFiles()!!.map(::DocumentFile)
 fun findFile(name:String)=File(uri,name).takeIf{it.exists()}?.let(::DocumentFile)
 fun createDirectory(name:String)=File(uri,name).takeIf{it.mkdir()}?.let(::DocumentFile)
 fun createFile(mime:String,name:String)=File(uri,name).takeIf{it.createNewFile()}?.let(::DocumentFile)
 fun delete()=uri.deleteRecursively()
}
data class Grant(val uri:File, val isReadPermission:Boolean, val isWritePermission:Boolean)
object FakeResolver {
 val persistedUriPermissions=mutableListOf<Grant>()
 fun getType(uri:File):String?=null
 fun openInputStream(uri:File)=uri.inputStream()
 fun openOutputStream(uri:File,mode:String)=uri.outputStream()
}
class PublicFolders(val context:Context,val workspaces:WorkspaceManager,val folder:File){
 val prefs=Prefs()
 var savedTree:File?=null
 fun treeUri()=savedTree
'''+grant_check+'''
 fun root()=DocumentFile(folder)
 fun workspace()=workspaces.current()
 fun legacyHash(id:String)=digest(id)
'''+storage+'''
}
'''+code+'''
fun main(){
 fun id()=java.util.UUID.randomUUID().toString()
 val c=Context(File("."))
 val w=WorkspaceManager(c)
 val i=id();val u=id();val b=id();val f=id();val n="YAPI-0001"
 val guest=w.activateGuest(i,n)
 check(runCatching{w.publicDirectory(guest.identity)}.isFailure)
 check(!w.bindGuestDirectory("YAPI-0002",b))
 check(w.bindGuestDirectory(n,b) && !w.bindGuestDirectory(n,id()))
 check(w.publicDirectory(guest.identity)==b)
 val fresh=File("APPartman").apply{mkdir()}
 val d=PublicFolders(c,w,fresh)
 check(!d.hasTreeUri())
 d.savedTree=fresh
 val permissions=c.contentResolver.persistedUriPermissions
 permissions.add(Grant(File("other"),true,true))
 permissions.add(Grant(fresh,true,false))
 check(!d.hasTreeUri())
 permissions.add(Grant(fresh,true,true))
 check(d.hasTreeUri())
 permissions.clear()
 check(!d.hasTreeUri())
 println("PASS missing, wrong, read-only, valid and revoked folder grants")
 d.ensureAppFolders()
 check(fresh.list()!!.toList()==listOf(b))
 check(d.backupDisplayPath()=="Telefon/APPartman/$b/Yedekler")
 val oldGuest=File("oldGuest").apply{mkdir()}
 val prior=File(oldGuest,"Misafir/"+d.legacyHash(i)+"/"+n+"/Belgeler/receipt.pdf")
 prior.parentFile.mkdirs();prior.writeText("before")
 val migrated=PublicFolders(c,w,oldGuest)
 migrated.ensureAppFolders();migrated.ensureAppFolders()
 check(File(oldGuest,"$b/Belgeler/receipt.pdf").readText()=="before" && prior.readText()=="before")
 val doc=File(guest.documents,"receipt")
 doc.writeText("original")
 check(w.prepareGuestBinding(i,u,b,n,f))
 val restarted=WorkspaceManager(c)
 val account=restarted.activateVerifiedAccount(u,b,n,true)
 check(restarted.publicDirectory(account.identity)==b)
 PublicFolders(c,restarted,fresh).ensureAppFolders()
 check(fresh.list()!!.toList()==listOf(b))
 val oldAccount=File("oldAccount").apply{mkdir()}
 val u2=id();val b2=id()
 val oldFile=File(oldAccount,"Hesaplar/"+d.legacyHash(u2)+"/"+n+"/Yedekler/old.json")
 oldFile.parentFile.mkdirs();oldFile.writeText("backup")
 restarted.activateVerifiedAccount(u2,b2,n,true)
 PublicFolders(c,restarted,oldAccount).ensureAppFolders()
 check(File(oldAccount,"$b2/Yedekler/old.json").readText()=="backup")
 check(oldFile.exists() && !File(oldAccount,d.legacyHash(u2)).exists())
 restarted.activateVerifiedAccount(u,b,n,true)
 println("PASS public UUID paths, guest promotion, old guest and account copies")
 check(account.root==guest.root && restarted.storageIdentity(account.identity)==guest.identity)
 check(doc.readText()=="original")
 check(runCatching{restarted.activateGuest(i,n)}.isFailure)
 check(restarted.activateGuest(i,"YAPI-0002").root.walk().none{it.name=="receipt"})
 check(restarted.activateVerifiedAccount(id(),b,n,true).root!=guest.root)
 check(restarted.activateVerifiedAccount(u,b,n,true).root==guest.root)
 check(c.filesDir.walk().count{it.name=="receipt"}==1)
 println("PASS native workspace, existing documents, restart, isolation and no duplicates")
 // Reset cleanup must be limited to known APPartman UUID directories and historical
 // scoped folders. A revoked permission must fail before deleting any files.
 val knownBackup=File(fresh,"$b/Yedekler/one.json").apply{writeText("known")}
 val other=File(fresh,""+id()+"/Yedekler/keep.json").apply{parentFile.mkdirs();writeText("foreign")}
 val legacy=File(fresh,"$b/foreign.txt").apply{writeText("not managed")}
 val oldUnscoped=File(fresh,"Belgeler/old.pdf").apply{parentFile.mkdirs();writeText("3.2.3")}
 val previousAccount=File(fresh,"Hesaplar/"+d.legacyHash(u)+"/"+n+"/Yedekler/prior.json").apply{parentFile.mkdirs();writeText("previous")}
 val scopes=org.json.JSONArray(listOf(org.json.JSONObject(mapOf("userId" to u,"buildingId" to b,"localNo" to n))))
 check(runCatching{d.clearManagedPublicFoldersForReset(i,scopes)}.isFailure)
 check(knownBackup.exists() && previousAccount.exists())
 permissions.add(Grant(fresh,true,true))
 d.clearManagedPublicFoldersForReset(i,scopes)
 check(!knownBackup.exists() && !previousAccount.exists())
 check(other.readText()=="foreign" && legacy.readText()=="not managed" && oldUnscoped.readText()=="3.2.3")
 d.clearManagedPublicFoldersForReset(i,scopes)
 println("PASS explicit reset scope, permission failure, unrelated and legacy unscoped data preserved")

}
''')
    compiler=os.environ.get("KOTLIN_LIB")
    if compiler:
        subprocess.run(['java','-cp',compiler+'/*','org.jetbrains.kotlin.cli.jvm.K2JVMCompiler','-no-reflect','-no-stdlib','-classpath',compiler+'/kotlin-stdlib.jar',str(p),'-d','test.jar'],cwd=td,check=True)
        subprocess.run(['java','-cp','test.jar:'+compiler+'/kotlin-stdlib.jar','TestKt'],cwd=td,check=True)
    else:
        subprocess.run(['kotlinc',str(p),'-include-runtime','-d','test.jar'],cwd=td,check=True)
        subprocess.run(['java','-jar','test.jar'],cwd=td,check=True)
