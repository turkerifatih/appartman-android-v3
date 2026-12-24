package com.appartman.app

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.Executors

open class NewsJob : JobService() {
    @Volatile private var running: JobParameters? = null

    override fun onStartJob(params: JobParameters): Boolean {
        running = params
        NewsClient.queue.execute {
            if (running === params) {
                runCatching {
                    val probe = params.extras.getString("probe")
                    if (probe == null) NewsClient.check(applicationContext)
                    else NewsClient.receiveProbe(applicationContext, probe)
                }
                if (running === params) jobFinished(params, false)
            }
        }
        return true
    }
    override fun onStopJob(params: JobParameters): Boolean {
        running = null
        return false
    }
}

/** Only the scoped session handle and its random delivery key survive process death. */
internal object NewsClient {
    private const val JOB = 34001
    val queue = Executors.newSingleThreadExecutor()
    private fun prefs(c: Context) = c.getSharedPreferences("ap_news", Context.MODE_PRIVATE)
    private val gate = Any()
    private var generation = 0

    private fun detach(sid: String, key: String) {
        runCatching { rpc("news_push_detach", JSONObject().put("p_sid",sid).put("p_secret",key)) }
    }

    fun clear(c: Context) = synchronized(gate) {
        val p = prefs(c)
        val sid = p.getString("sid", null)
        val key = p.getString("key", null)
        if (sid != null && key != null) queue.execute { detach(sid, key) }
        c.getSystemService(JobScheduler::class.java)?.cancel(34002)
        c.getSystemService(JobScheduler::class.java)?.cancel(34003)
        c.getSystemService(android.app.NotificationManager::class.java)?.cancel(344)
        generation++
        prefs(c).edit().clear().apply()
        c.getSystemService(JobScheduler::class.java)?.cancel(JOB)
        val service = c.getSystemService(android.app.NotificationManager::class.java)
        service?.activeNotifications?.filter { it.tag != null }?.forEach { service.cancel(it.tag, it.id) }
    }

    fun sync(c: Context, token: String) {
        val claims = JSONObject(String(Base64.decode(token.split('.')[1], Base64.URL_SAFE)))
        val sid = UUID.fromString(claims.getString("session_id")).toString()
        val p = prefs(c)
        val ticket = synchronized(gate) {
            if (sid != p.getString("sid", null)) clear(c)
            generation
        }
        queue.execute {
            runCatching {
                if (synchronized(gate) { generation != ticket }) return@execute
                val notices = OperationNotifications(c)
                val enabled = notices.enabled()
                val secret = p.getString("key", null) ?: (UUID.randomUUID().toString()+UUID.randomUUID()).replace("-", "")
                val refresh = System.currentTimeMillis() - p.getLong("time", 0L) !in 0L..3600000L ||
                    enabled != p.getBoolean("enabled", false) || !p.contains("key")
                if (refresh) {
                    val data = JSONObject().put("p_version", 34000).put("p_enabled", enabled).put("p_secret", secret)
                    kotlin.check(rpc("news_subscribe", data, token).trim('"') == sid)
                    synchronized(gate) {
                        if (ticket != generation) {
                            queue.execute { detach(sid,secret) }
                            return@execute
                        }
                        p.edit().putString("sid", sid).putString("key", secret)
                            .putLong("time", System.currentTimeMillis()).putBoolean("enabled", enabled).apply()
                    }
                }
                // Registration may finish after login or rotate while this account is active.
                // A failed push binding must never block the existing inbox.
                val fid = if (enabled) c.getSharedPreferences("ap_fcm_test", Context.MODE_PRIVATE).getString("fid", null) else null
                if (refresh || fid != p.getString("bound", null)) {
                    runCatching {
                        if (fid != null) {
                            val args = JSONObject().put("p_secret",secret).put("p_fid",fid)
                            kotlin.check(rpc("news_push_bind",args,token) == "true")
                        } else if (p.contains("bound")) {
                            rpc("news_push_detach",JSONObject().put("p_sid",sid).put("p_secret",secret))
                        }
                        synchronized(gate) {
                            if (ticket == generation) p.edit().putString("bound",fid).apply()
                            else queue.execute { detach(sid,secret) }
                        }
                    }
                }
                synchronized(gate) {
                    if (ticket != generation) return@execute
                    val scheduler = c.getSystemService(JobScheduler::class.java) ?: return@execute
                    if (scheduler.allPendingJobs.none { it.id == JOB }) {
                        scheduler.schedule(JobInfo.Builder(JOB, ComponentName(c, NewsJob::class.java))
                            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                            .setPersisted(true).setPeriodic(15 * 60 * 1000L).build())
                    }
                }
                check(c)
            }
        }
    }

    fun receiveProbe(c: Context, probe: String) {
        val p = prefs(c)
        val key = p.getString("key",null) ?: return
        val sid = p.getString("sid",null) ?: return
        val args = JSONObject().put("p_sid",sid).put("p_secret",key).put("p_probe",probe)
        if (rpc("news_probe_received",args) != "true") return
        synchronized(gate) {
            if (key == p.getString("key",null) && sid == p.getString("sid",null)) {
                OperationNotifications(c).postMessage("APPartman · FCM denemesi",
                    "Bu telefona uzaktan deneme bildirimi ulaştı.",344)
            }
        }
    }

    fun check(c: Context) {
        val p = prefs(c)
        val key = p.getString("key", null) ?: return
        val sid = p.getString("sid", null) ?: return
        val args = JSONObject().put("p_secret", key).put("p_sid", sid)
        val items = JSONArray(rpc("news_poll", args))
        if (items.length() == 0) return
        val ack = JSONObject()
        val notices = OperationNotifications(c)
        notices.createChannel()
        synchronized(gate) {
            if (key != p.getString("key", null) || sid != p.getString("sid", null)) return
            for (i in 0 until items.length()) {
                val row = items.getJSONObject(i)
                val id = row.getString("id")
                ack.put(id, notices.postMessage(row.getString("title"), row.getString("body"), id.hashCode(), id))
            }
        }
        rpc("news_poll", args.put("p_ack", ack))
    }

    private fun rpc(name: String, data: JSONObject, jwt: String? = null): String {
        val conn = URL(SessionVerifier.PROJECT_URL + "/rest/v1/rpc/" + name).openConnection() as HttpURLConnection
        try {
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 9000
            conn.readTimeout = 12000
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.setRequestProperty("apikey", SessionVerifier.PUBLISHABLE_KEY)
            if (jwt != null) conn.setRequestProperty("Authorization", "Bearer " + jwt)
            conn.outputStream.use { it.write(data.toString().toByteArray()) }
            require(conn.responseCode in 200..299)
            return conn.inputStream.bufferedReader().use { it.readText().trim() }
        } finally { conn.disconnect() }
    }
}
