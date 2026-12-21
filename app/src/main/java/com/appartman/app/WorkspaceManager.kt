package com.appartman.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Isolated local workspace paths and Android-Keystore encryption for APPartman 3.3.0.
 *
 * IMPORTANT: authenticated identities may only be activated after SessionVerifier has
 * checked the access token with Supabase Auth and confirmed active building membership.
 * A UUID received from JavaScript alone is not an authorization credential.
 *
 * Legacy 3.2.x folders are deliberately never inspected, moved, imported, or deleted.
 */
class WorkspaceManager(context: Context) {
    private val appContext = context.applicationContext
    private val root = File(appContext.filesDir, "workspaces_v1").apply { mkdirs() }
    private val migrationPrefs = appContext.getSharedPreferences("appartman_workspace_migrations_v1", Context.MODE_PRIVATE)
    @Volatile private var active: WorkspaceIdentity? = null

    sealed class WorkspaceIdentity {
        abstract val localBuildingNo: String
        data class Guest(val installationId: String, override val localBuildingNo: String) : WorkspaceIdentity()
        data class Account(val userId: String, val buildingId: String, override val localBuildingNo: String) : WorkspaceIdentity()
    }

    data class Workspace internal constructor(
        val identity: WorkspaceIdentity,
        val root: File,
        val data: File,
        val documents: File,
        val receipts: File,
        val decisions: File,
        val backups: File,
        val logs: File,
        val localBuildingNo: String
    )

    /** Guest data is isolated per installation and never aliases an account workspace. */
    @Synchronized
    fun activateGuest(installationId: String, localBuildingNo: String = "YAPI-0001"): Workspace {
        require(installationId.matches(Regex("[A-Za-z0-9_-]{8,100}"))) { "Geçersiz misafir alanı kimliği." }
        requireLocalBuildingNo(localBuildingNo)
        return activate(WorkspaceIdentity.Guest(installationId, localBuildingNo))
    }

    /** Call only from native code after remote token + membership verification succeeds. */
    @Synchronized
    internal fun activateVerifiedAccount(userId: String, buildingId: String, localBuildingNo: String): Workspace {
        requireUuid(userId, "Kullanıcı")
        requireUuid(buildingId, "Bina")
        requireLocalBuildingNo(localBuildingNo)
        return activate(WorkspaceIdentity.Account(userId.lowercase(), buildingId.lowercase(), localBuildingNo))
    }

    @Synchronized
    fun lockWorkspace() { active = null }

    @Synchronized
    fun current(): Workspace {
        val identity = active ?: error("Önce doğrulanmış bir APPartman çalışma alanı açılmalıdır.")
        return workspaceFor(identity)
    }

    @Synchronized
    fun hasActiveWorkspace(): Boolean = active != null

    /** Synchronous startup gate: WebView may read account data only when the native
     * workspace already matches the cached account/building identity. */
    @Synchronized
    fun isActiveWorkspace(userId: String, buildingId: String, localBuildingNo: String? = null): Boolean {
        val current = active ?: return false
        val user = userId.trim()
        val building = buildingId.trim()
        return if (user.isBlank()) {
            current is WorkspaceIdentity.Guest && (localBuildingNo.isNullOrBlank() || current.localBuildingNo == localBuildingNo)
        } else {
            current is WorkspaceIdentity.Account &&
                current.userId.equals(user, ignoreCase = true) &&
                current.buildingId.equals(building, ignoreCase = true) &&
                (localBuildingNo.isNullOrBlank() || current.localBuildingNo == localBuildingNo)
        }
    }

    private fun activate(identity: WorkspaceIdentity): Workspace {
        val workspace = workspaceFor(identity)
        active = identity
        return workspace
    }

    private fun workspaceFor(identity: WorkspaceIdentity): Workspace {
        val namespace = when (identity) {
            is WorkspaceIdentity.Guest -> "guest/${digest(identity.installationId)}"
            is WorkspaceIdentity.Account -> "users/${digest(identity.userId)}/buildings/${digest(identity.buildingId)}"
        }
        val legacyBase = File(root, namespace).canonicalFile
        check(legacyBase.path.startsWith(root.canonicalPath + File.separator)) { "Çalışma alanı yolu geçersiz." }
        val base = File(legacyBase, identity.localBuildingNo).canonicalFile
        check(base.path.startsWith(legacyBase.path + File.separator)) { "Yerel Yapı No klasör yolu geçersiz." }
        val migrationKey = "copied_" + digest(identityKey(identity)) + "_" + identity.localBuildingNo
        if (!migrationPrefs.getBoolean(migrationKey, false)) {
            if (legacyBase.exists() && legacyBase.isDirectory) copyLegacyContents(legacyBase, base, identity.localBuildingNo)
            else check(base.mkdirs() || base.isDirectory) { "Yerel yapı klasörü oluşturulamadı." }
            migrationPrefs.edit().putBoolean(migrationKey, true).apply()
        }
        check(base.mkdirs() || base.isDirectory) { "Yerel yapı klasörü oluşturulamadı." }
        val dirs = listOf("Veriler", "Belgeler", "Makbuzlar", "Kararlar", "Yedekler", "Loglar")
            .associateWith { name -> File(base, name).apply { if (!exists()) check(mkdirs()) { "$name klasörü oluşturulamadı." }; check(isDirectory) } }
        return Workspace(identity, base, dirs.getValue("Veriler"), dirs.getValue("Belgeler"),
            dirs.getValue("Makbuzlar"), dirs.getValue("Kararlar"), dirs.getValue("Yedekler"), dirs.getValue("Loglar"), identity.localBuildingNo)
    }

    /** Non-destructively copy the active guest building into its newly verified account workspace. */
    @Synchronized
    fun copyGuestWorkspaceToCurrent(installationId: String, localBuildingNo: String) {
        val account = active as? WorkspaceIdentity.Account
            ?: error("Hesap çalışma alanı doğrulanmadan yerel veriler taşınamaz.")
        requireLocalBuildingNo(localBuildingNo)
        check(account.localBuildingNo == localBuildingNo) { "Yerel Yapı No eşleşmiyor." }
        require(installationId.matches(Regex("[A-Za-z0-9_-]{8,100}"))) { "Misafir alanı kimliği geçersiz." }
        val source = workspaceFor(WorkspaceIdentity.Guest(installationId, localBuildingNo)).root
        val target = workspaceFor(account).root
        if (source.canonicalPath != target.canonicalPath && source.exists()) {
            copyLegacyContents(source, target, "")
        }
    }

    /** Copy pre-YAPI workspace files once; the original source remains untouched as rollback. */
    private fun copyLegacyContents(source: File, target: File, skipName: String) {
        check(target.mkdirs() || target.isDirectory) { "Yerel yapı klasörü oluşturulamadı." }
        source.listFiles()?.forEach { item ->
            if (item.name == skipName) return@forEach
            val destination = File(target, item.name)
            if (item.isDirectory) {
                if (!destination.exists()) check(destination.mkdirs()) { "Eski klasör kopyalanamadı: ${item.name}" }
                copyLegacyContents(item, destination, "")
            } else if (item.isFile && !destination.exists()) {
                item.copyTo(destination, overwrite = false)
            }
        }
    }

    /** AES-256-GCM encryption. The key never leaves Android Keystore. */
    fun encrypt(plain: ByteArray): ByteArray {
        require(plain.isNotEmpty()) { "Şifrelenecek veri boş." }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, keyFor(current()))
        val encrypted = cipher.doFinal(plain)
        return MAGIC + cipher.iv + encrypted
    }

    fun decrypt(payload: ByteArray): ByteArray {
        require(payload.size > MAGIC.size + IV_LENGTH && payload.copyOfRange(0, MAGIC.size).contentEquals(MAGIC)) {
            "Şifreli dosya biçimi tanınmıyor."
        }
        val iv = payload.copyOfRange(MAGIC.size, MAGIC.size + IV_LENGTH)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, keyFor(current()), GCMParameterSpec(TAG_BITS, iv))
        return cipher.doFinal(payload.copyOfRange(MAGIC.size + IV_LENGTH, payload.size))
    }

    private fun keyFor(workspace: Workspace): SecretKey {
        val alias = "appartman_ws_${digest(identityKey(workspace.identity))}"
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(alias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .setKeySize(256)
            .build())
        return generator.generateKey()
    }

    private fun identityKey(identity: WorkspaceIdentity): String = when (identity) {
        is WorkspaceIdentity.Guest -> "guest:${identity.installationId}"
        is WorkspaceIdentity.Account -> "account:${identity.userId}:${identity.buildingId}"
    }

    private fun requireLocalBuildingNo(value: String) {
        require(value.matches(Regex("^YAPI-[0-9]{4,8}$"))) { "Yerel Yapı No geçersiz." }
    }

    private fun requireUuid(value: String, label: String) {
        require(value.matches(UUID_REGEX)) { "$label kimliği geçersiz." }
    }

    private fun digest(value: String): String = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

    companion object {
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val IV_LENGTH = 12
        private const val TAG_BITS = 128
        private val MAGIC = byteArrayOf(0x41, 0x50, 0x57, 0x31) // APW1
        private val UUID_REGEX = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$")
    }
}
