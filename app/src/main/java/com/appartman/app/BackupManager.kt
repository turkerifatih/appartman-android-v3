package com.appartman.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import androidx.documentfile.provider.DocumentFile
import java.io.File

class BackupManager(private val context: Context) {
    private val prefs = context.getSharedPreferences("appartman_v3", Context.MODE_PRIVATE)
    private val privateDir = File(context.filesDir, "recovery-backups").apply { mkdirs() }
    private val shareDir = File(context.cacheDir, "shared").apply { mkdirs() }
    private val documentDir = File(context.filesDir, "documents").apply { mkdirs() }
    fun setTreeUri(uri: Uri) { prefs.edit().putString(KEY_TREE_URI, uri.toString()).apply() }
    fun hasTreeUri(): Boolean = treeUri() != null
    private fun treeUri(): Uri? = prefs.getString(KEY_TREE_URI, null)?.let(Uri::parse)
    private fun root(): DocumentFile { val uri=treeUri() ?: error("Önce APPartman klasörünü seçerek erişim izni verin."); return DocumentFile.fromTreeUri(context, uri) ?: error("Seçilen klasöre erişilemiyor.") }
    fun ensureAppFolders() {
        val base = root()
        listOf("Veriler", "Makbuzlar", "Belgeler", "Kararlar", "Dökümler", "Yedekler", "Loglar").forEach { name ->
            val existing = base.findFile(name)
            if (existing == null) check(base.createDirectory(name) != null) { "$name klasörü oluşturulamadı." }
            else check(existing.isDirectory) { "$name adı bir dosya tarafından kullanılıyor." }
        }
    }
    private fun folder(name: String): DocumentFile {
        val base = root()
        base.findFile(name)?.takeIf { it.isDirectory }?.let { return it }
        if (name == "Dökümler") {
            val legacy = (base.findFile("Döküm") ?: base.findFile("Doküman"))?.takeIf { it.isDirectory }
            if (legacy != null && legacy.renameTo("Dökümler")) {
                base.findFile("Dökümler")?.takeIf { it.isDirectory }?.let { return it }
            }
        }
        return base.createDirectory(name) ?: error("$name klasörü oluşturulamadı.")
    }
    /** App-private document storage. State keeps only the returned opaque ID and metadata. */
    fun savePrivateDocument(id: String, mime: String, bytes: ByteArray): Map<String, Any> {
        require(id.matches(Regex("[A-Za-z0-9_-]{8,100}"))) { "Geçersiz belge kimliği." }
        require(bytes.isNotEmpty()) { "Belge boş kaydedilemez." }
        val file = File(documentDir, id + ".bin")
        val temp = File(documentDir, id + ".tmp")
        try {
            temp.outputStream().buffered().use { it.write(bytes); it.flush() }
            check(temp.length() == bytes.size.toLong()) { "Belge yazımı doğrulanamadı." }
            if (file.exists()) check(file.delete()) { "Önceki belge dosyası değiştirilemedi." }
            check(temp.renameTo(file)) { "Belge kalıcı dosyaya aktarılamadı." }
            return mapOf("id" to id, "mime" to mime, "size" to file.length(), "storage" to "app-private")
        } catch (e: Exception) { temp.delete(); throw e }
    }
    fun readPrivateDocument(id: String, mime: String): String {
        require(id.matches(Regex("[A-Za-z0-9_-]{8,100}"))) { "Geçersiz belge kimliği." }
        val file = File(documentDir, id + ".bin")
        check(file.isFile) { "Belge dosyası bulunamadı." }
        val encoded = android.util.Base64.encodeToString(file.readBytes(), android.util.Base64.NO_WRAP)
        return "data:${mime.ifBlank { "application/octet-stream" }};base64,$encoded"
    }
    fun deletePrivateDocument(id: String): Boolean {
        require(id.matches(Regex("[A-Za-z0-9_-]{8,100}"))) { "Geçersiz belge kimliği." }
        val file = File(documentDir, id + ".bin")
        return !file.exists() || file.delete()
    }
    fun privateDocumentExists(id: String): Boolean = id.matches(Regex("[A-Za-z0-9_-]{8,100}")) && File(documentDir, id + ".bin").isFile

    fun savePrivateBackup(json: String, name: String) { File(privateDir, safe(name)).writeText(json, Charsets.UTF_8) }
    fun readPrivateBackup(name: String): String? { val f=File(privateDir, safe(name)); return if(f.isFile) f.readText(Charsets.UTF_8) else null }
    fun writePublicFile(folderName: String, name: String, mime: String, bytes: ByteArray): Uri =
        writePublicFile(folderName, name, mime) { output -> output.write(bytes) }

    /** Write to a sibling temp file; replace the old file only after a successful flush. */
    fun writePublicFile(folderName: String, name: String, mime: String, writer: (java.io.OutputStream) -> Unit): Uri {
        val dir = folder(folderName)
        val targetName = safe(name)
        val token = java.util.UUID.randomUUID().toString().replace("-", "")
        val tempName = safe(".$targetName.tmp-$token")
        val backupName = safe(".$targetName.bak-$token")
        val temp = dir.createFile(mime, tempName) ?: error("Geçici dosya oluşturulamadı: $targetName")
        var previousMoved = false
        try {
            val stream = context.contentResolver.openOutputStream(temp.uri, "w")
                ?: error("Dosya yazma akışı açılamadı: $targetName")
            var bytesWritten = 0L
            val counting = object : java.io.FilterOutputStream(stream) {
                override fun write(value: Int) { out.write(value); bytesWritten++ }
                override fun write(buffer: ByteArray, offset: Int, length: Int) {
                    out.write(buffer, offset, length)
                    bytesWritten += length
                }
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
            val finalFile = dir.findFile(targetName)?.takeIf { it.isFile }
                ?: error("Kaydedilen dosya doğrulanamadı: $targetName")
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
    fun readPublicFile(folderName: String, name: String): String? { val f=folder(folderName).findFile(safe(name)) ?: return null; return context.contentResolver.openInputStream(f.uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } }
    fun findPublicFile(folderName: String, name: String): Uri? = folder(folderName).findFile(safe(name))?.takeIf { it.isFile }?.uri
    fun listPublicFiles(folderName: String, suffix: String): List<Map<String, Any>> = folder(folderName).listFiles().filter { it.isFile && it.name?.endsWith(suffix,true)==true }.mapNotNull { file -> file.name?.let { mapOf("name" to it, "modified" to (file.lastModified() / 1000L)) } }.sortedByDescending { it["modified"] as Long }
    fun writeShareCache(name: String, bytes: ByteArray, mime: String): Uri { val f=File(shareDir,safe(name)); f.writeBytes(bytes); return FileProvider.getUriForFile(context,"${context.packageName}.files",f) }
    fun shareFile(uri: Uri, title: String) { val intent=Intent(Intent.ACTION_SEND).apply { type=context.contentResolver.getType(uri) ?: "*/*"; putExtra(Intent.EXTRA_STREAM,uri); putExtra(Intent.EXTRA_TITLE,title); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK) }; context.startActivity(Intent.createChooser(intent,"APPartman ile paylaş").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    fun openFile(uri: Uri, mime: String, title: String) { val intent=Intent(Intent.ACTION_VIEW).apply { setDataAndType(uri,mime); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK) }; try { context.startActivity(intent) } catch (_: Exception) { shareFile(uri,title) } }
    private fun safe(value: String): String { val n=value.substringAfterLast('/').substringAfterLast('\\').replace(Regex("[^A-Za-z0-9._-]"),"_").take(120); require(n.isNotBlank() && n!="." && n!="..") { "Geçersiz dosya adı." }; return n }
    companion object { private const val KEY_TREE_URI="backup_tree_uri" }
}
