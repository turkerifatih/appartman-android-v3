package com.appartman.app

import org.json.JSONArray
import org.json.JSONObject
import android.content.Context
import java.io.BufferedReader
import java.io.InputStream
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/**
 * Native Supabase session + building membership verifier for APPartman 3.4.0.
 *
 * Call from a background thread (never the Android main thread). This class does not
 * refresh tokens, create buildings, mutate Supabase data, or trust a user UUID supplied
 * by JavaScript. The identity is taken only from GET /auth/v1/user.
 */
class SessionVerifier(
    context: Context,
    private val workspaceManager: WorkspaceManager,
    private val projectUrl: String = PROJECT_URL,
    private val publishableKey: String = PUBLISHABLE_KEY,
    private val connectTimeoutMs: Int = 12_000,
    private val readTimeoutMs: Int = 15_000
) {
    private val verifiedPrefs = context.applicationContext.getSharedPreferences("appartman_verified_workspace_v1", Context.MODE_PRIVATE)

    sealed class Result {
        data class Activated(val userId: String, val buildingId: String, val role: String) : Result()
        data class Rejected(val reason: Rejection, val httpStatus: Int? = null) : Result()
        data class TemporaryFailure(val reason: String, val httpStatus: Int? = null) : Result()
    }

    enum class Rejection {
        EMPTY_TOKEN,
        INVALID_TOKEN,
        INVALID_USER_RESPONSE,
        INVALID_BUILDING_ID,
        NOT_A_MEMBER,
        BUILDING_NOT_ACTIVE
    }

    /**
     * Verifies token at Supabase Auth, checks the exact selected membership under RLS,
     * checks that the building itself is active, and only then activates the workspace.
     * A failed attempt locks the currently selected workspace to prevent account leakage;
     * it never deletes local data or revokes the stored Supabase session.
     */
    fun verifyAndActivate(accessToken: String, selectedBuildingId: String, localBuildingNo: String): Result {
        workspaceManager.lockWorkspace()

        if (accessToken.isBlank()) return Result.Rejected(Rejection.EMPTY_TOKEN)
        val buildingId = normalizeUuid(selectedBuildingId)
            ?: return Result.Rejected(Rejection.INVALID_BUILDING_ID)
        if (!localBuildingNo.matches(Regex("^YAPI-[0-9]{4,8}$"))) return Result.Rejected(Rejection.INVALID_BUILDING_ID)

        return try {
            val userResponse = request(
                path = "/auth/v1/user",
                accessToken = accessToken
            )
            if (userResponse.status == 401 || userResponse.status == 403) {
                return Result.Rejected(Rejection.INVALID_TOKEN, userResponse.status)
            }
            if (userResponse.status !in 200..299) {
                return Result.TemporaryFailure("Supabase Auth yanıtı başarısız.", userResponse.status)
            }

            val userId = try {
                normalizeUuid(JSONObject(userResponse.body).optString("id"))
            } catch (_: Exception) {
                null
            } ?: return Result.Rejected(Rejection.INVALID_USER_RESPONSE, userResponse.status)

            // building_members has user_id, building_id and role columns; it has no status column.
            val membershipResponse = request(
                path = "/rest/v1/building_members?select=building_id,role" +
                    "&user_id=eq.$userId&building_id=eq.$buildingId",
                accessToken = accessToken
            )
            if (membershipResponse.status == 401) {
                return Result.Rejected(Rejection.INVALID_TOKEN, membershipResponse.status)
            }
            if (membershipResponse.status == 403) {
                return Result.Rejected(Rejection.NOT_A_MEMBER, membershipResponse.status)
            }
            if (membershipResponse.status !in 200..299) {
                return Result.TemporaryFailure("Bina üyeliği doğrulanamadı.", membershipResponse.status)
            }

            val membership = try {
                val rows = JSONArray(membershipResponse.body)
                if (rows.length() == 0) null else rows.getJSONObject(0)
            } catch (_: Exception) {
                return Result.TemporaryFailure("Üyelik yanıtı okunamadı.", membershipResponse.status)
            } ?: return Result.Rejected(Rejection.NOT_A_MEMBER, membershipResponse.status)

            val returnedBuildingId = normalizeUuid(membership.optString("building_id"))
            if (returnedBuildingId != buildingId) {
                return Result.Rejected(Rejection.NOT_A_MEMBER, membershipResponse.status)
            }
            val role = membership.optString("role").trim()
            if (role.isEmpty()) return Result.Rejected(Rejection.NOT_A_MEMBER, membershipResponse.status)

            val buildingResponse = request(
                path = "/rest/v1/buildings?select=id,status&id=eq.$buildingId&status=eq.active",
                accessToken = accessToken
            )
            if (buildingResponse.status == 401) {
                return Result.Rejected(Rejection.INVALID_TOKEN, buildingResponse.status)
            }
            if (buildingResponse.status == 403) {
                return Result.Rejected(Rejection.BUILDING_NOT_ACTIVE, buildingResponse.status)
            }
            if (buildingResponse.status !in 200..299) {
                return Result.TemporaryFailure("Bina durumu doğrulanamadı.", buildingResponse.status)
            }

            val activeBuilding = try {
                val rows = JSONArray(buildingResponse.body)
                rows.length() > 0 && normalizeUuid(rows.getJSONObject(0).optString("id")) == buildingId
            } catch (_: Exception) {
                return Result.TemporaryFailure("Bina yanıtı okunamadı.", buildingResponse.status)
            }
            if (!activeBuilding) return Result.Rejected(Rejection.BUILDING_NOT_ACTIVE, buildingResponse.status)

            // No user/building identity from JavaScript is used here; both came from
            // Auth's verified response and the RLS-protected membership query.
            workspaceManager.activateVerifiedAccount(userId, buildingId, localBuildingNo, role == "owner")
            verifiedPrefs.edit()
                .putString(KEY_USER_ID, userId)
                .putString(KEY_BUILDING_ID, buildingId)
                .putString(KEY_LOCAL_BUILDING_NO, localBuildingNo)
                .putString(KEY_ROLE, role)
                .putLong(KEY_VERIFIED_AT, System.currentTimeMillis())
                .putString(KEY_ACCESS_TOKEN_SHA256, sha256(accessToken))
                .apply()
            Result.Activated(userId, buildingId, role)
        } catch (e: Exception) {
            // Includes offline, DNS, TLS, and timeout failures. Keep data and session intact.
            Result.TemporaryFailure(e.message?.take(180) ?: "Ağ bağlantısı kurulamadı.")
        }
    }

    /**
     * Offline fallback is limited to the exact account/building pair previously verified
     * online by this native verifier on this installation. It cannot activate a new identity.
     */
    /** Explicit sign-out revokes only this installation's offline verification, never its data. */
    fun forgetLocalSession() {
        check(verifiedPrefs.edit().clear().commit()) { "Yerel oturum doğrulaması temizlenemedi." }
    }

    fun forgetIfMatching(user: String, building: String) {
        if (verifiedPrefs.getString(KEY_USER_ID, null) == user &&
            verifiedPrefs.getString(KEY_BUILDING_ID, null) == building) {
            verifiedPrefs.edit().clear().commit()
        }
    }

    fun restorePreviouslyVerifiedOffline(userId: String, selectedBuildingId: String, localBuildingNo: String, accessToken: String): Result {
        workspaceManager.lockWorkspace()
        if (accessToken.isBlank()) return Result.Rejected(Rejection.EMPTY_TOKEN)
        val user = normalizeUuid(userId) ?: return Result.Rejected(Rejection.INVALID_USER_RESPONSE)
        val building = normalizeUuid(selectedBuildingId) ?: return Result.Rejected(Rejection.INVALID_BUILDING_ID)
        if (!localBuildingNo.matches(Regex("^YAPI-[0-9]{4,8}$"))) return Result.Rejected(Rejection.INVALID_BUILDING_ID)
        val savedUser = verifiedPrefs.getString(KEY_USER_ID, null)
        val savedBuilding = verifiedPrefs.getString(KEY_BUILDING_ID, null)
        val savedLocalBuildingNo = verifiedPrefs.getString(KEY_LOCAL_BUILDING_NO, null)
        val verifiedAt = verifiedPrefs.getLong(KEY_VERIFIED_AT, 0L)
        val ageMs = System.currentTimeMillis() - verifiedAt
        // Offline restore is installation-local and bound to the exact account, building and local Yapı No.
        // Local records remain available offline indefinitely after a successful online verification.
        if (user != savedUser || building != savedBuilding || savedLocalBuildingNo != localBuildingNo || verifiedAt <= 0L ||
            verifiedPrefs.getString(KEY_ACCESS_TOKEN_SHA256, null) != sha256(accessToken) ||
            ageMs < 0L) {
            return Result.Rejected(Rejection.NOT_A_MEMBER)
        }
        val role = verifiedPrefs.getString(KEY_ROLE, null)?.takeIf { it.isNotBlank() }
            ?: return Result.Rejected(Rejection.NOT_A_MEMBER)
        workspaceManager.activateVerifiedAccount(user, building, localBuildingNo)
        return Result.Activated(user, building, role)
    }

    /** Native cleanup only accepts a receipt confirmed by the actual project. */
    internal fun deletionIdentity(accessToken: String): String {
        val response = request("/auth/v1/user", accessToken)
        check(response.status in 200..299) { "Hesap doğrulanamadı." }
        val user = JSONObject(response.body)
        check(!user.optBoolean("is_anonymous", true)) { "Misafir hesabı silinemez." }
        return checkNotNull(normalizeUuid(user.optString("id")))
    }

    internal fun deletionStatus(receipt: String): JSONObject {
        require(receipt.matches(Regex("^[0-9a-f]{64}$")))
        val connection = (URL(projectUrl.trimEnd('/') + "/functions/v1/account-deletion").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"; connectTimeout = connectTimeoutMs; readTimeout = readTimeoutMs
            instanceFollowRedirects = false; useCaches = false; doOutput = true
            setRequestProperty("apikey", publishableKey)
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Cache-Control", "no-store")
        }
        return try {
            connection.outputStream.use { it.write(JSONObject().put("operation", "status").put("receipt", receipt).toString().toByteArray(Charsets.UTF_8)) }
            check(connection.responseCode in 200..299) { "Bulut silme durumu doğrulanamadı." }
            val body = connection.inputStream.bufferedReader().use { it.readText() }
            check(body.length <= MAX_RESPONSE_CHARS)
            JSONObject(body)
        } finally { connection.disconnect() }
    }

    private fun sha256(value: String): String = java.security.MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

    private fun constantTimeEquals(a: String, b: String): Boolean {
        if (a.length != b.length) return false
        var diff = 0
        for (i in a.indices) diff = diff or (a[i].code xor b[i].code)
        return diff == 0
    }

    private data class HttpResult(val status: Int, val body: String)

    private fun request(path: String, accessToken: String): HttpResult {
        val base = projectUrl.trimEnd('/')
        val connection = (URL(base + path).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            useCaches = false
            instanceFollowRedirects = false
            setRequestProperty("apikey", publishableKey)
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Cache-Control", "no-store")
        }
        return try {
            val status = connection.responseCode
            val stream: InputStream? = if (status in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.use { input ->
                BufferedReader(InputStreamReader(input, Charsets.UTF_8)).use { reader ->
                    val output = StringBuilder()
                    val buffer = CharArray(2048)
                    var total = 0
                    while (true) {
                        val count = reader.read(buffer)
                        if (count < 0) break
                        total += count
                        if (total > MAX_RESPONSE_CHARS) throw IllegalStateException("Supabase yanıtı beklenenden büyük.")
                        output.append(buffer, 0, count)
                    }
                    output.toString()
                }
            } ?: ""
            HttpResult(status, body)
        } finally {
            connection.disconnect()
        }
    }

    private fun normalizeUuid(value: String?): String? {
        val candidate = value?.trim() ?: return null
        if (!UUID_REGEX.matches(candidate)) return null
        return try { UUID.fromString(candidate).toString() } catch (_: Exception) { null }
    }

    companion object {
        internal const val PROJECT_URL = "https://odsqjtjqodkwfvnwehus.supabase.co"
        // Publishable key only. Never place a Supabase secret/service_role key in Android.
        internal const val PUBLISHABLE_KEY = "sb_publishable_V3u8C_URw51ovLzvNU8uzQ_ncZmykfi"
        private const val MAX_RESPONSE_CHARS = 256 * 1024
        private const val KEY_USER_ID = "last_verified_user_id"
        private const val KEY_BUILDING_ID = "last_verified_building_id"
        private const val KEY_LOCAL_BUILDING_NO = "last_verified_local_building_no"
        private const val KEY_ROLE = "last_verified_role"
        private const val KEY_ACCESS_TOKEN_SHA256 = "verified_access_token_sha256" // retained for backwards-compatible preference migration
        private const val KEY_VERIFIED_AT = "last_verified_at_epoch_ms"
        private val UUID_REGEX = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$")
    }
}
