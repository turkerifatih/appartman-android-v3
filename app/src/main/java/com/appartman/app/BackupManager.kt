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
    fun setTreeUri(uri: Uri) { prefs.edit().putString(KEY_TREE_URI, uri.toString()).apply() }
    fun hasTreeUri(): Boolean = treeUri() != null
    private fun treeUri(): Uri? = prefs.getString(KEY_TREE_URI, null)?.let(Uri::parse)
    private fun root(): DocumentFile { val uri=treeUri() ?: error("Önce APPartman klasörünü seçerek erişim izni verin."); return DocumentFile.fromTreeUri(context, uri) ?: error("Seçilen klasöre erişilemiyor.") }
    private fun folder(name: String): DocumentFile {
        val base = root()
        val canonical = if (name == "Döküm") "Dökümler" else name
        base.findFile(canonical)?.takeIf { it.isDirectory }?.let { return it }
        if (canonical == "Dökümler") {
            // Keep existing user files: migrate the old singular folder instead of creating a second one.
            val legacy = listOf("Döküm", "Doküman").firstNotNullOfOrNull { old ->
                base.findFile(old)?.takeIf { it.isDirectory }
            }
            if (legacy != null && legacy.renameTo("Dökümler")) {
                base.findFile("Dökümler")?.takeIf { it.isDirectory }?.let { return it }
            }
        }
        return base.createDirectory(canonical) ?: error("$canonical klasörü oluşturulamadı.")
    }

    fun ensureAppFolders() {
        listOf("Yedekler", "Belgeler", "Makbuzlar", "Kararlar", "Dökümler").forEach { folder(it) }
    }
    fun savePrivateDocument(id: String, folderName: String, fileName: String, mime: String, bytes: ByteArray): Uri {
        require(id.matches(Regex("[A-Za-z0-9_-]{1,100}"))) { "Geçersiz belge kimliği." }
        require(folderName in setOf("Belgeler", "Makbuzlar", "Kararlar", "Döküm", "Dökümler")) { "Geçersiz belge klasörü." }
        val uri = writePublicFile(folderName, fileName, mime, bytes)
        prefs.edit().putString("private_doc_$id", "$folderName|$fileName|$mime").apply()
        return uri
    }
    fun documentSize(uri: Uri): Long = DocumentFile.fromSingleUri(context, uri)?.length() ?: 0L
    fun readPrivateDocument(id: String): ByteArray {
        val record = prefs.getString("private_doc_$id", null) ?: error("Belge kaydı bulunamadı.")
        val parts = record.split("|", limit = 3)
        require(parts.size == 3) { "Belge kaydı bozuk." }
        val file = folder(parts[0]).findFile(safe(parts[1])) ?: error("Belge dosyası bulunamadı.")
        return context.contentResolver.openInputStream(file.uri)?.use { it.readBytes() } ?: error("Belge okunamadı.")
    }
    fun clearApplicationDocuments() {
        listOf("Belgeler", "Makbuzlar", "Kararlar", "Dökümler").forEach { name ->
            val dir = folder(name)
            dir.listFiles().filter { it.isFile }.forEach { file ->
                check(file.delete()) { "Dosya silinemedi: ${file.name ?: name}" }
            }
        }
        prefs.all.keys.filter { it.startsWith("private_doc_") }.forEach { prefs.edit().remove(it).apply() }
    }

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
            if (previousMoved && dir.findFile(targetName) == null) {
                try { dir.findFile(backupName)?.renameTo(targetName) } catch (_: Exception) {}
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
