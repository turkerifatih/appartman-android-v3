package com.appartman.app

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Base64
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/** JavaScript bridge. All storage calls are scoped by the native active workspace. */
class AppBridge(
    private val activity: Activity,
    private val storage: BackupManager,
    private val workspaceManager: WorkspaceManager,
    private val sessionVerifier: SessionVerifier,
    private val installationId: String,
    private val requestFolder: (String) -> Unit,
    private val exit: () -> Unit
) {
    private val io = Executors.newSingleThreadExecutor()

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

    private fun run(id: String, action: () -> Any?) {
        try { resolve(id, action()) }
        catch (e: Exception) { resolve(id, error = e.message ?: "Android dosya işlemi başarısız.") }
    }

    /** The token is verified natively; no user UUID from JavaScript is accepted. */
    @JavascriptInterface
    fun verifyAccountWorkspace(id: String, accessToken: String, userId: String, buildingId: String, localBuildingNo: String) {
        io.execute {
            clearShareCacheBestEffort()
            // A failed switch must never leave the previous user's workspace writable.
            workspaceManager.lockWorkspace()
            when (val result = sessionVerifier.verifyAndActivate(accessToken, buildingId, localBuildingNo)) {
                is SessionVerifier.Result.Activated -> {
                    // The authenticated identity comes from Supabase Auth, not JavaScript.
                    // Reject a mismatched JS candidate so HTML storage cannot select another namespace.
                    if (!result.userId.equals(userId, ignoreCase = true) ||
                        !result.buildingId.equals(buildingId, ignoreCase = true)) {
                        workspaceManager.lockWorkspace()
                        resolve(id, JSONObject()
                            .put("status", "rejected")
                            .put("reason", "IDENTITY_MISMATCH"))
                    } else {
                        resolve(id, JSONObject()
                            .put("status", "activated")
                            .put("userId", result.userId)
                            .put("buildingId", result.buildingId)
                            .put("role", result.role))
                    }
                }
                is SessionVerifier.Result.Rejected -> {
                    if (result.reason == SessionVerifier.Rejection.NOT_A_MEMBER ||
                        result.reason == SessionVerifier.Rejection.BUILDING_NOT_ACTIVE) {
                        sessionVerifier.forgetIfMatching(userId, buildingId)
                    }
                    resolve(id, JSONObject().put("status", "rejected")
                        .put("reason", result.reason.name)
                        .put("httpStatus", result.httpStatus ?: JSONObject.NULL))
                }
                is SessionVerifier.Result.TemporaryFailure -> when (val cached = sessionVerifier.restorePreviouslyVerifiedOffline(userId, buildingId, localBuildingNo, accessToken)) {
                    is SessionVerifier.Result.Activated -> resolve(id, JSONObject()
                        .put("status", "offline_restored")
                        .put("userId", cached.userId)
                        .put("buildingId", cached.buildingId)
                        .put("role", cached.role)
                        .put("reason", result.reason))
                    else -> resolve(id, JSONObject()
                        .put("status", "temporary_failure")
                        .put("reason", result.reason)
                        .put("httpStatus", result.httpStatus ?: JSONObject.NULL))
                }
            }
        }
    }

    /** Explicit offline/guest transition. The guest namespace is stable per installation. */
    @JavascriptInterface fun activateGuestWorkspace(id: String, localBuildingNo: String) = run(id) {
        clearShareCacheBestEffort()
        workspaceManager.activateGuest(installationId, localBuildingNo)
        JSONObject().put("status", "guest")
    }

    /** Locking never deletes the previous account's files or Keystore key. */
    @JavascriptInterface fun lockWorkspace(id: String) = run(id) {
        clearShareCacheBestEffort()
        workspaceManager.lockWorkspace()
        true
    }

    /** Explicit sign-out is serialized behind any already started native verification. */
    @JavascriptInterface fun endLocalSession(id: String) {
        io.execute {
            run(id) {
                clearShareCacheBestEffort()
                workspaceManager.lockWorkspace()
                sessionVerifier.forgetLocalSession()
                true
            }
        }
    }

    /** Only wipes files of this installation and its APPartman-managed public folders.
     * Android clears private files, WebView data, preferences and the installation ID itself.
     * A successful clear terminates this process; no cloud account/building operation occurs.
     */
    @JavascriptInterface fun resetApplication(id: String, scopesJson: String) {
        io.execute {
            run(id) {
                val manager = activity.getSystemService(android.app.ActivityManager::class.java)
                    ?: error("Android sıfırlama hizmeti bulunamadı.")
                storage.clearManagedPublicFoldersForReset(installationId, JSONArray(scopesJson))
                check(manager.clearApplicationUserData()) { "Android yerel uygulama verilerini sıfırlayamadı." }
                true
            }
        }
    }

    private val deletionPrefs = activity.getSharedPreferences("appartman_account_deletion_v1", Context.MODE_PRIVATE)

    @JavascriptInterface fun prepareAccountDeletion(id: String, accessToken: String, receipt: String, scopesJson: String) {
        io.execute { run(id) {
            require(receipt.matches(Regex("^[0-9a-f]{64}$")))
            val user = sessionVerifier.deletionIdentity(accessToken)
            val existing = deletionPrefs.getString("receipt", null)
            check(existing == null || existing == receipt) { "Önce devam eden hesap silme işlemini tamamlayın." }
            val scopes = JSONArray(scopesJson)
            require(scopes.length() <= 5000)
            storage.preflightAccountDeletion()
            check(deletionPrefs.edit().putString("receipt", receipt).putString("user", user)
                .putString("scopes", scopes.toString())
                .putString("promoted", JSONArray(workspaceManager.promotedAccountSources(user).map { it.second }).toString()).commit())
            clearShareCacheBestEffort()
            workspaceManager.lockWorkspace()
            sessionVerifier.forgetLocalSession()
            JSONObject().put("user_id", user)
        } }
    }

    @JavascriptInterface fun pendingAccountDeletion(id: String) = run(id) {
        JSONObject().put("receipt", deletionPrefs.getString("receipt", null) ?: JSONObject.NULL)
            .put("user_id", deletionPrefs.getString("user", null) ?: JSONObject.NULL)
    }

    @JavascriptInterface fun finishAccountDeletion(id: String, receipt: String) {
        io.execute { run(id) {
            check(deletionPrefs.getString("receipt", null) == receipt) { "Yerel silme kaydı eşleşmedi." }
            val user = checkNotNull(deletionPrefs.getString("user", null))
            val status = sessionVerifier.deletionStatus(receipt)
            check(status.optString("phase") == "complete" && status.optString("user_id") == user) { "Bulut silme işlemi henüz tamamlanmadı." }
            val uuid = Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
            require(uuid.matches(user))
            val deleted = status.getJSONArray("deleted_buildings")
            val ids = (0 until deleted.length()).map { deleted.getString(it) }.toSet()
            require(ids.all { uuid.matches(it) })
            val scopes = JSONArray(deletionPrefs.getString("scopes", "[]"))
            val localIds = (0 until scopes.length()).map { scopes.getJSONObject(it) }
                .filter { it.optString("userId") == user }.map { it.optString("buildingId") }.filter { uuid.matches(it) }.toSet()
            storage.clearPublicAccountFiles(user, ids)
            workspaceManager.deleteAccountWorkspaces(user, ids + localIds)
            sessionVerifier.forgetLocalSession()
            // Retain the receipt until WebView has finished its separate localStorage purge.
            check(deletionPrefs.edit().putBoolean("native_done", true).commit())
            status.put("promoted_local_nos", JSONArray(deletionPrefs.getString("promoted", "[]")))
        } }
    }

    @JavascriptInterface fun acknowledgeAccountDeletion(id: String, receipt: String) = run(id) {
        check(deletionPrefs.getString("receipt", null) == receipt && deletionPrefs.getBoolean("native_done", false))
        check(deletionPrefs.edit().clear().commit())
        true
    }

    /** A stale share-cache cleanup failure must never block an account/guest switch. */
    private fun clearShareCacheBestEffort() {
        if (!workspaceManager.hasActiveWorkspace()) return
        try { storage.clearActiveShareCache() }
        catch (e: Exception) { android.util.Log.w("APPartmanStorage", "Paylaşım önbelleği temizlenemedi", e) }
    }

    @JavascriptInterface fun isActiveWorkspace(userId: String, buildingId: String, localBuildingNo: String): Boolean =
        workspaceManager.isActiveWorkspace(userId, buildingId, localBuildingNo)

    @JavascriptInterface fun revokeLocalAccess(user: String, building: String) {
        sessionVerifier.forgetIfMatching(user, building)
        if (workspaceManager.isActiveWorkspace(user, building)) {
            workspaceManager.lockWorkspace()
            clearShareCacheBestEffort()
        }
    }

    @JavascriptInterface fun prepareGuestBinding(user: String, building: String, number: String, fileId: String): Boolean =
        runCatching { workspaceManager.prepareGuestBinding(installationId, user, building, number, fileId) }.getOrDefault(false)

    @JavascriptInterface fun bindGuestDirectory(number: String, building: String): Boolean =
        runCatching { workspaceManager.bindGuestDirectory(number, building) }.getOrDefault(false)

    @JavascriptInterface fun getInstallationId(): String = installationId

    @JavascriptInterface fun hasBackupFolderAccess(): Boolean = storage.hasTreeUri()
    @JavascriptInterface fun chooseBackupFolder(id: String) { activity.runOnUiThread { requestFolder(id) } }
    @JavascriptInterface fun saveBackup(id: String, json: String, name: String) = run(id) { storage.savePrivateBackup(json, name); JSONObject().put("privateSaved", true) }
    @JavascriptInterface fun publishBackup(id: String, json: String, name: String) = run(id) { storage.writePublicFile("Yedekler", name, "application/json", json.toByteArray()); JSONObject().put("displayPath", storage.backupDisplayPath()) }
    @JavascriptInterface fun listBackups(id: String) = run(id) { JSONArray(storage.listPublicFiles("Yedekler", ".json")) }
    @JavascriptInterface fun readBackup(id: String, name: String) = run(id) { storage.readPublicFile("Yedekler", name) ?: storage.readPrivateBackup(name) ?: error("Yedek bulunamadı.") }
    @JavascriptInterface fun validateBackupWorkspace(id: String, json: String) = run(id) {
        storage.validateBackupWorkspace(json)
        JSONObject().put("valid", true)
    }

    @JavascriptInterface fun savePrivateDocument(id: String, documentId: String, dataUrl: String, folderName: String, fileName: String) = run(id) {
        val contentType = mime(dataUrl)
        val bytes = decode(dataUrl)
        // Keep the encrypted private copy if publishing to shared storage fails.
        val meta = storage.savePrivateDocument(documentId, contentType, bytes)
        storage.writePublicFile(folderName, fileName, contentType, bytes)
        meta
    }
    @JavascriptInterface fun saveSyncedDocument(id: String, documentId: String, dataUrl: String) = run(id) {
        val contentType = mime(dataUrl)
        val bytes = decode(dataUrl)
        storage.savePrivateDocument(documentId, contentType, bytes)
    }
    @JavascriptInterface fun readPrivateDocument(id: String, documentId: String, contentType: String) = run(id) { storage.readPrivateDocument(documentId, contentType) }
    @JavascriptInterface fun deletePrivateDocument(id: String, documentId: String) = run(id) { storage.deletePrivateDocument(documentId) }
    @JavascriptInterface fun ensureAppFolders(id: String) = run(id) { storage.ensureAppFolders(); true }
    @JavascriptInterface fun clearAppDataFiles(id: String) = run(id) { error("Çalışma alanı verileri bu ekrandan topluca silinemez. Kayıtlarınız koruma altında.") }
    @JavascriptInterface fun saveReceipt(id: String, dataUrl: String, name: String) = run(id) { storage.writePublicFile("Makbuzlar", name, mime(dataUrl), decode(dataUrl)); "OK" }
    @JavascriptInterface fun saveDocument(id: String, dataUrl: String, name: String) = run(id) {
        val folder = if (name.startsWith("APT-GDR-", ignoreCase = true)) "Belgeler" else "Dökümler"
        storage.writePublicFile(folder, name, mime(dataUrl), decode(dataUrl)); "OK"
    }
    @JavascriptInterface fun saveDecisionDocument(id: String, dataUrl: String, name: String) = run(id) { storage.writePublicFile("Kararlar", name, mime(dataUrl), decode(dataUrl)); "OK" }
    @JavascriptInterface fun openSavedDocument(id: String, folderName: String, name: String, title: String, contentType: String) = run(id) {
        val uri = storage.findPublicFile(folderName, name) ?: error("$folderName klasöründe $name bulunamadı.")
        activity.runOnUiThread { storage.openFile(uri, contentType, title) }; true
    }
    @JavascriptInterface fun shareDataUrl(id: String, dataUrl: String, name: String, title: String) = run(id) {
        val uri = storage.writeShareCache(name, decode(dataUrl), mime(dataUrl))
        activity.runOnUiThread { storage.shareFile(uri, title) }; true
    }
    @JavascriptInterface fun openDocumentAndView(id: String, dataUrl: String, name: String, title: String, contentType: String) = run(id) {
        val uri = storage.writeShareCache(name, decode(dataUrl), contentType)
        activity.runOnUiThread { storage.openFile(uri, contentType, title) }; true
    }
    @JavascriptInterface fun shareTransferCode(id: String, code: String) = run(id) {
        require(code.matches(Regex("[A-F0-9]{40}")))
        val intent = Intent(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_TEXT, "APPartman devir kodu\n$code")
        activity.runOnUiThread { activity.startActivity(Intent.createChooser(intent, "Devir kodunu paylaş")) }
        true
    }
    @JavascriptInterface fun copyText(id: String, text: String) = run(id) {
        val cm = activity.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("APPartman", text)); true
    }
    @JavascriptInterface fun saveSvgPdfAndOpen(id: String, svg: String, name: String, title: String, folderName: String) {
        (activity as? MainActivity)?.createPdfFromSvg(id, svg, name, title, folderName.ifBlank { "Dökümler" })
            ?: resolve(id, error = "PDF oluşturma ekranı açılamadı.")
    }
    @JavascriptInterface fun saveImagePdfAndOpen(id: String, dataUrl: String, name: String, title: String, folderName: String) {
        (activity as? MainActivity)?.createPdfFromImage(id, dataUrl, name, title, folderName.ifBlank { "Makbuzlar" })
            ?: resolve(id, error = "PDF oluşturma ekranı açılamadı.")
    }
    @JavascriptInterface fun syncNews(token: String) {
        runCatching { NewsClient.sync(activity.applicationContext, token) }
    }

    @JavascriptInterface fun clearNews() {
        runCatching { NewsClient.clear(activity.applicationContext) }
    }

    @JavascriptInterface fun consumeNews(): String = (activity as? MainActivity)?.pendingNews?.getAndSet("") ?: ""

    @JavascriptInterface fun operationEvent(event: String) {
        if (workspaceManager.hasActiveWorkspace()) activity.runOnUiThread { (activity as? MainActivity)?.operationEvent(event) }
    }

    @JavascriptInterface fun exitApp() { activity.runOnUiThread { exit() } }

    fun close() { io.shutdownNow() }

    private fun decode(data: String): ByteArray {
        val comma = data.indexOf(',')
        require(data.startsWith("data:") && comma > 0) { "Geçersiz dosya verisi." }
        return Base64.decode(data.substring(comma + 1), Base64.DEFAULT)
    }
    private fun mime(data: String): String = data.substringAfter("data:", "application/octet-stream").substringBefore(';')
}
