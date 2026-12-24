package com.appartman.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import androidx.documentfile.provider.DocumentFile
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

/** Workspace-scoped storage. Legacy global folders are intentionally never read or modified. */
class BackupManager(
    private val context: Context,
    private val workspaces: WorkspaceManager
) {
    // This URI is only the user's SAF permission root, not a data namespace.
    // Actual files are placed below a distinct account/building or guest directory.
    private val prefs = context.getSharedPreferences("appartman_storage_permissions_v1", Context.MODE_PRIVATE)

    fun setTreeUri(uri: Uri) { prefs.edit().putString(KEY_TREE_URI, uri.toString()).apply() }
    fun hasTreeUri(): Boolean = treeUri() != null
    private fun treeUri(): Uri? = prefs.getString(KEY_TREE_URI, null)?.let(Uri::parse)

    private fun workspace() = workspaces.current()
    private fun workspacePrivateDir(): File = File(workspace().root, "NativeStorage").apply { if (!exists()) check(mkdirs()) }
    private fun privateDocumentDir(): File = File(workspacePrivateDir(), "Belgeler").apply { if (!exists()) check(mkdirs()) }
    private fun privateBackupDir(): File = File(workspacePrivateDir(), "Yedekler").apply { if (!exists()) check(mkdirs()) }
    private fun shareDir(): File = File(File(context.cacheDir, "shared_v1"), workspace().root.name).apply { if (!exists()) check(mkdirs()) }

    private fun root(): DocumentFile {
        val uri = treeUri() ?: error("Önce APPartman klasörünü seçerek erişim izni verin.")
        return DocumentFile.fromTreeUri(context, uri) ?: error("Seçilen klasöre erişilemiyor.")
    }

    private fun publicPath(identity: WorkspaceManager.WorkspaceIdentity): List<String> = when (identity) {
        is WorkspaceManager.WorkspaceIdentity.Guest ->
            listOf("Misafir", digest(identity.installationId), identity.localBuildingNo)
        is WorkspaceManager.WorkspaceIdentity.Account ->
            listOf(digest(identity.userId), identity.localBuildingNo)
    }

    fun backupDisplayPath(): String =
        "Telefon/APPartman/" + publicPath(workspaces.storageIdentity(workspace().identity)).joinToString("/") + "/Yedekler"

    /** Only read the former account path for the same account and building. */
    @Synchronized
    private fun scopedRoot(): DocumentFile {
        val identity = workspaces.storageIdentity(workspace().identity)
        val base = root()
        val parts = publicPath(identity)
        val parent = parts.dropLast(1).fold(base, ::ensureDirectory)
        val localRoot = ensureDirectory(parent, parts.last())
        val migrationKey = when (identity) {
            is WorkspaceManager.WorkspaceIdentity.Guest ->
                "guest_" + digest(identity.installationId) + "_" + identity.localBuildingNo
            is WorkspaceManager.WorkspaceIdentity.Account ->
                "flat_v1_" + digest(localRoot.uri.toString()) + "_" + digest(identity.buildingId)
        }
        if (!prefs.getBoolean(migrationKey, false)) {
            when (identity) {
                is WorkspaceManager.WorkspaceIdentity.Guest ->
                    copyDirectoryContents(parent, localRoot, identity.localBuildingNo)
                is WorkspaceManager.WorkspaceIdentity.Account -> {
                    val oldAccount = base.findFile("Hesaplar")?.findFile(parts.first())
                    // Prefer the most recent YAPI folder over the older hashed layout.
                    for (name in listOf(identity.localBuildingNo, digest(identity.buildingId))) {
                        val source = oldAccount?.findFile(name) ?: continue
                        if (source.isDirectory && source.uri != localRoot.uri) {
                            copyDirectoryContents(source, localRoot)
                        }
                    }
                }
            }
            prefs.edit().putBoolean(migrationKey, true).apply()
        }
        return localRoot
    }

    /** Idempotent, non-destructive migration: source folders remain as recovery copies. */
    private fun copyDirectoryContents(source: DocumentFile, target: DocumentFile, skipName: String? = null) {
        source.listFiles().forEach { item ->
            val name = item.name ?: return@forEach
            if (name == skipName || name.matches(Regex("YAPI-[0-9]{4,8}")) || name.contains(".tmp-") || name.contains(".bak-")) return@forEach
            if (item.isDirectory) {
                val child = ensureDirectory(target, name)
                copyDirectoryContents(item, child)
            } else if (item.isFile && target.findFile(name) == null) {
                val mime = context.contentResolver.getType(item.uri) ?: "application/octet-stream"
                val created = target.createFile(mime, name) ?: error("Eski dosya yeni yapı klasörüne kopyalanamadı: $name")
                try {
                    context.contentResolver.openInputStream(item.uri)?.use { input ->
                        context.contentResolver.openOutputStream(created.uri, "w")?.use { output -> input.copyTo(output) }
                            ?: error("Yeni dosya yazılamadı: $name")
                    } ?: error("Eski dosya okunamadı: $name")
                } catch (failure: Exception) {
                    // A partial new file must not mask the original on the next retry.
                    runCatching { created.delete() }
                    throw failure
                }
            }
        }
    }

    fun ensureAppFolders() {
        val base = scopedRoot()
        listOf("Veriler", "Makbuzlar", "Belgeler", "Kararlar", "Dökümler", "Yedekler", "Loglar").forEach { ensureDirectory(base, it) }
    }

    private fun ensureDirectory(parent: DocumentFile, name: String): DocumentFile {
        val existing = parent.findFile(name)
        if (existing != null) {
            check(existing.isDirectory) { "$name adı bir dosya tarafından kullanılıyor." }
            return existing
        }
        return parent.createDirectory(name) ?: error("$name klasörü oluşturulamadı.")
    }

    private fun folder(name: String): DocumentFile {
        require(name in ALLOWED_PUBLIC_FOLDERS) { "Geçersiz APPartman klasörü." }
        val base = scopedRoot()
        // Historical spelling aliases remain local to this workspace only.
        val actual = when (name) {
            "Dökümler" -> "Dökümler"
            else -> name
        }
        return ensureDirectory(base, actual)
    }

    /** Private documents are encrypted with this workspace's Keystore key. */
    fun savePrivateDocument(id: String, mime: String, bytes: ByteArray): Map<String, Any> {
        requireId(id); require(bytes.isNotEmpty()) { "Belge boş kaydedilemez." }
        val file = File(privateDocumentDir(), "$id.apw")
        writeAtomically(file, workspaces.encrypt(bytes))
        return mapOf("id" to id, "mime" to mime, "size" to bytes.size, "storage" to "app-private-encrypted")
    }

    fun readPrivateDocument(id: String, mime: String): String {
        requireId(id)
        val file = File(privateDocumentDir(), "$id.apw")
        check(file.isFile) { "Belge dosyası bulunamadı." }
        val bytes = workspaces.decrypt(file.readBytes())
        val encoded = android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
        return "data:${mime.ifBlank { "application/octet-stream" }};base64,$encoded"
    }

    fun deletePrivateDocument(id: String): Boolean {
        requireId(id)
        val file = File(privateDocumentDir(), "$id.apw")
        return !file.exists() || file.delete()
    }

    fun privateDocumentExists(id: String): Boolean { requireId(id); return File(privateDocumentDir(), "$id.apw").isFile }

    fun savePrivateBackup(json: String, name: String) {
        val payload = workspaces.encrypt(json.toByteArray(Charsets.UTF_8))
        writeAtomically(File(privateBackupDir(), safe(name) + ".apw"), payload)
    }

    fun readPrivateBackup(name: String): String? {
        val file = File(privateBackupDir(), safe(name) + ".apw")
        return if (file.isFile) String(workspaces.decrypt(file.readBytes()), Charsets.UTF_8) else null
    }

    /** Native enforcement: never return a backup that belongs to another workspace. */
    fun validateBackupWorkspace(json: String): Boolean {
        val payload = try { org.json.JSONObject(json) }
            catch (_: Exception) { throw IllegalArgumentException("Yedek JSON biçimi geçersiz.") }
        val data = payload.optJSONObject("data")
            ?: throw IllegalArgumentException("Yedek veri bölümü bulunamadı.")
        val owner = data.optJSONObject("workspace")
        return when (val identity = workspace().identity) {
            is WorkspaceManager.WorkspaceIdentity.Account -> {
                if (owner == null) throw IllegalArgumentException("Bu eski yedekte hesap/yapı sahipliği bilgisi yok. Hesap açıkken geri yükleme engellendi.")
                val backupUser = owner.optString("userId", "")
                val backupBuilding = owner.optString("buildingId", "")
                val cfg = data.optJSONObject("apt")?.optJSONObject("cfg")
                if (owner.isNull("userId") && backupBuilding == "guest" &&
                    cfg?.optString("localBuildingUuid") == identity.buildingId &&
                    workspaces.matchesPromotedFile(identity, cfg.optString("fileWorkspaceUuid"))) return true
                if (!backupUser.equals(identity.userId, ignoreCase = true) ||
                    !backupBuilding.equals(identity.buildingId, ignoreCase = true)) {
                    throw IllegalArgumentException("Bu yedek farklı bir kullanıcıya veya yapıya ait. Geri yükleme engellendi.")
                }
                true
            }
            is WorkspaceManager.WorkspaceIdentity.Guest -> {
                // Legacy unowned backups may only be reviewed/restored in explicit guest mode.
                val backupUser = if (owner == null || owner.isNull("userId")) "" else owner.optString("userId", "")
                val backupBuilding = owner?.optString("buildingId", "guest") ?: "guest"
                if (owner != null && (backupUser.isNotBlank() || backupBuilding != "guest")) {
                    throw IllegalArgumentException("Hesap yedeği misafir çalışma alanına geri yüklenemez.")
                }
                true
            }
        }
    }

    fun writePublicFile(folderName: String, name: String, mime: String, bytes: ByteArray): Uri =
        writePublicFile(folderName, name, mime) { output -> output.write(bytes) }

    /** SAF write uses sibling temp + rollback; old workspace file survives a failed replacement. */
    fun writePublicFile(folderName: String, name: String, mime: String, writer: (java.io.OutputStream) -> Unit): Uri {
        val dir = folder(folderName)
        val targetName = safe(name)
        val token = java.util.UUID.randomUUID().toString().replace("-", "")
        val tempName = safe(".$targetName.tmp-$token")
        val backupName = safe(".$targetName.bak-$token")
        val temp = dir.createFile(mime, tempName) ?: error("Geçici dosya oluşturulamadı: $targetName")
        var previousMoved = false
        try {
            val stream = context.contentResolver.openOutputStream(temp.uri, "w") ?: error("Dosya yazma akışı açılamadı: $targetName")
            var bytesWritten = 0L
            val counting = object : java.io.FilterOutputStream(stream) {
                override fun write(value: Int) { out.write(value); bytesWritten++ }
                override fun write(buffer: ByteArray, offset: Int, length: Int) { out.write(buffer, offset, length); bytesWritten += length }
            }
            counting.use { output -> writer(output); output.flush() }
            require(bytesWritten > 0L) { "Yeni dosya boş yazıldı: $targetName" }
            val previous = dir.findFile(targetName)?.takeIf { it.isFile }
            if (previous != null) {
                check(previous.renameTo(backupName)) { "Eski dosya güvenli biçimde yedeklenemedi: $targetName" }
                previousMoved = true
                check(dir.findFile(backupName)?.isFile == true) { "Eski dosyanın geçici yedeği doğrulanamadı: $targetName" }
            }
            check(temp.renameTo(targetName)) { "Yeni dosya adına geçirilemedi: $targetName" }
            val finalFile = dir.findFile(targetName)?.takeIf { it.isFile } ?: error("Kaydedilen dosya doğrulanamadı: $targetName")
            if (previousMoved) dir.findFile(backupName)?.delete()
            return finalFile.uri
        } catch (error: Exception) {
            try { temp.delete() } catch (_: Exception) {}
            if (previousMoved) {
                try {
                    val partial = dir.findFile(targetName)
                    if (partial != null) check(partial.delete()) { "Başarısız yeni dosya temizlenemedi: $targetName" }
                    val backup = dir.findFile(backupName)
                    if (backup != null) check(backup.renameTo(targetName)) { "Önceki dosya geri yüklenemedi: $targetName" }
                } catch (rollbackError: Exception) {
                    throw IllegalStateException("Dosya yazımı başarısız oldu; önceki dosya geri yüklenirken hata oluştu: ${rollbackError.message}", error)
                }
            }
            throw error
        }
    }

    fun readPublicFile(folderName: String, name: String): String? {
        val f = folder(folderName).findFile(safe(name)) ?: return null
        return context.contentResolver.openInputStream(f.uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
    }
    fun findPublicFile(folderName: String, name: String): Uri? = folder(folderName).findFile(safe(name))?.takeIf { it.isFile }?.uri
    fun listPublicFiles(folderName: String, suffix: String): List<Map<String, Any>> = folder(folderName).listFiles()
        .filter { it.isFile && it.name?.endsWith(suffix, true) == true }
        .mapNotNull { file -> file.name?.let { mapOf("name" to it, "modified" to (file.lastModified() / 1000L)) } }
        .sortedByDescending { it["modified"] as Long }

    fun writeShareCache(name: String, bytes: ByteArray, mime: String): Uri {
        val file = File(shareDir(), safe(name))
        writeAtomically(file, bytes)
        return FileProvider.getUriForFile(context, "${context.packageName}.files", file)
    }
    fun clearActiveShareCache() { shareDir().listFiles()?.forEach { it.delete() } }
    fun shareFile(uri: Uri, title: String) {
        val intent = Intent(Intent.ACTION_SEND).apply { type = context.contentResolver.getType(uri) ?: "*/*"; putExtra(Intent.EXTRA_STREAM, uri); putExtra(Intent.EXTRA_TITLE, title); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK) }
        context.startActivity(Intent.createChooser(intent, "APPartman ile paylaş").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    fun openFile(uri: Uri, mime: String, title: String) {
        val intent = Intent(Intent.ACTION_VIEW).apply { setDataAndType(uri, mime); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK) }
        try { context.startActivity(intent) } catch (_: Exception) { shareFile(uri, title) }
    }

    private fun writeAtomically(target: File, bytes: ByteArray) {
        val token = java.util.UUID.randomUUID().toString().replace("-", "")
        val temp = File(target.parentFile, target.name + ".tmp-" + token)
        val backup = File(target.parentFile, target.name + ".bak-" + token)
        try {
            FileOutputStream(temp).use { it.write(bytes); it.fd.sync() }
            check(temp.length() == bytes.size.toLong()) { "Dosya yazımı doğrulanamadı." }
            if (backup.exists()) check(backup.delete()) { "Eski geçici yedek temizlenemedi." }
            if (target.exists()) check(target.renameTo(backup)) { "Önceki dosya korunamadı." }
            if (!temp.renameTo(target)) {
                if (backup.exists()) backup.renameTo(target)
                error("Yeni dosya kalıcı konumuna taşınamadı.")
            }
            if (backup.exists()) backup.delete()
        } catch (e: Exception) {
            temp.delete()
            if (!target.exists() && backup.exists()) backup.renameTo(target)
            throw e
        }
    }

    private fun requireId(id: String) { require(id.matches(Regex("[A-Za-z0-9_-]{8,100}"))) { "Geçersiz belge kimliği." } }
    private fun safe(value: String): String {
        val raw = value.substringAfterLast('/').substringAfterLast('\\').replace(Regex("[^A-Za-z0-9._-]"), "_")
        require(raw.isNotBlank() && raw != "." && raw != "..") { "Geçersiz dosya adı." }
        if (raw.length <= 120) return raw
        // Preserve a deterministic uniqueness suffix instead of truncating distinguishing tails.
        val suffix = "_" + digest(raw).take(16)
        return raw.take(120 - suffix.length) + suffix
    }
    private fun digest(value: String): String = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

    companion object {
        private const val KEY_TREE_URI = "backup_tree_uri_permission_root"
        private val ALLOWED_PUBLIC_FOLDERS = setOf("Veriler", "Makbuzlar", "Belgeler", "Kararlar", "Dökümler", "Yedekler", "Loglar")
    }
}
