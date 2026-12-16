package com.appartman.app

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.util.Base64
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject

class AppBridge(private val activity: Activity, private val storage: BackupManager, private val requestFolder: (String) -> Unit, private val exit: () -> Unit) {
    private fun resolve(id: String, value: Any? = null, error: String? = null) {
        val valueJs = when (value) {
            null -> "null"
            is String -> JSONObject.quote(value)
            is Boolean, is Number -> value.toString()
            is Map<*, *> -> JSONObject(value).toString()
            is List<*> -> JSONArray(value).toString()
            is JSONObject, is JSONArray -> value.toString()
            else -> JSONObject.quote(value.toString())
        }
        val errorJs = error?.let(JSONObject::quote) ?: "null"
        activity.runOnUiThread { (activity as? MainActivity)?.windowResolve(JSONObject.quote(id), valueJs, errorJs) }
    }
    @JavascriptInterface fun hasBackupFolderAccess(): Boolean = storage.hasTreeUri()
    @JavascriptInterface fun chooseBackupFolder(id: String) { activity.runOnUiThread { requestFolder(id) } }
    @JavascriptInterface fun saveBackup(id: String, json: String, name: String) = run(id) { storage.savePrivateBackup(json, name); JSONObject().put("privateSaved", true) }
    @JavascriptInterface fun publishBackup(id: String, json: String, name: String) = run(id) { storage.writePublicFile("Yedekler", name, "application/json", json.toByteArray()); JSONObject().put("displayPath", "Telefon/APPartman/Yedekler") }
    @JavascriptInterface fun listBackups(id: String) = run(id) { JSONArray(storage.listPublicFiles("Yedekler", ".json")) }
    @JavascriptInterface fun readBackup(id: String, name: String) = run(id) { storage.readPublicFile("Yedekler", name) ?: storage.readPrivateBackup(name) ?: error("Yedek bulunamadı.") }
    @JavascriptInterface fun savePrivateDocument(id: String, documentId: String, dataUrl: String, folderName: String, fileName: String) = run(id) {
        val contentType = mime(dataUrl)
        val bytes = decode(dataUrl)
        val meta = storage.savePrivateDocument(documentId, contentType, bytes)
        try { storage.writePublicFile(folderName, fileName, contentType, bytes) }
        catch (e: Exception) { storage.deletePrivateDocument(documentId); throw e }
        meta
    }
    @JavascriptInterface fun readPrivateDocument(id: String, documentId: String, contentType: String) = run(id) {
        storage.readPrivateDocument(documentId, contentType)
    }
    @JavascriptInterface fun deletePrivateDocument(id: String, documentId: String) = run(id) { storage.deletePrivateDocument(documentId) }
    @JavascriptInterface fun ensureAppFolders(id: String) = run(id) { storage.ensureAppFolders(); true }
    @JavascriptInterface fun saveReceipt(id: String, dataUrl: String, name: String) = run(id) { storage.writePublicFile("Makbuzlar", name, mime(dataUrl), decode(dataUrl)); "OK" }
    @JavascriptInterface fun saveDocument(id: String, dataUrl: String, name: String) = run(id) {
        val folder = if (name.startsWith("APT-GDR-", ignoreCase = true)) "Belgeler" else "Dökümler"
        storage.writePublicFile(folder, name, mime(dataUrl), decode(dataUrl))
        "OK"
    }
    @JavascriptInterface fun saveDecisionDocument(id: String, dataUrl: String, name: String) = run(id) { storage.writePublicFile("Kararlar", name, mime(dataUrl), decode(dataUrl)); "OK" }
    @JavascriptInterface fun openSavedDocument(id: String, folderName: String, name: String, title: String, contentType: String) = run(id) { val uri=storage.findPublicFile(folderName,name) ?: error("$folderName klasöründe $name bulunamadı."); activity.runOnUiThread { storage.openFile(uri,contentType,title) }; true }
    @JavascriptInterface fun shareDataUrl(id: String, dataUrl: String, name: String, title: String) = run(id) { val uri=storage.writeShareCache(name, decode(dataUrl), mime(dataUrl)); activity.runOnUiThread { storage.shareFile(uri, title) }; true }
    @JavascriptInterface fun openDocumentAndView(id: String, dataUrl: String, name: String, title: String, contentType: String) = run(id) { val uri=storage.writeShareCache(name, decode(dataUrl), contentType); activity.runOnUiThread { storage.openFile(uri, contentType, title) }; true }
    @JavascriptInterface fun copyText(id: String, text: String) = run(id) { val cm=activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager; cm.setPrimaryClip(ClipData.newPlainText("APPartman", text)); true }
    @JavascriptInterface fun saveSvgPdfAndOpen(id: String, svg: String, name: String, title: String, folderName: String) { (activity as? MainActivity)?.createPdfFromSvg(id, svg, name, title, folderName.ifBlank { "Dökümler" }) ?: resolve(id, error = "PDF oluşturma ekranı açılamadı.") }
    @JavascriptInterface fun saveImagePdfAndOpen(id: String, dataUrl: String, name: String, title: String, folderName: String) { (activity as? MainActivity)?.createPdfFromImage(id, dataUrl, name, title, folderName.ifBlank { "Makbuzlar" }) ?: resolve(id, error = "PDF oluşturma ekranı açılamadı.") }
    @JavascriptInterface fun exitApp() { activity.runOnUiThread { exit() } }
    private fun run(id: String, action: () -> Any?) { try { resolve(id, action()) } catch (e: Exception) { resolve(id, error = e.message ?: "Android dosya işlemi başarısız.") } }
    private fun decode(data: String): ByteArray { val comma=data.indexOf(','); require(data.startsWith("data:") && comma>0) { "Geçersiz dosya verisi." }; return Base64.decode(data.substring(comma+1), Base64.DEFAULT) }
    private fun mime(data: String): String = data.substringAfter("data:", "application/octet-stream").substringBefore(';')
}
