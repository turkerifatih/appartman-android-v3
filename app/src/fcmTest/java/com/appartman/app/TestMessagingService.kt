package com.appartman.app

import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/** Explicit opt-in debug builds only. The installation ID never goes to a WebView or log. */
class TestMessagingService : FirebaseMessagingService() {
    override fun onRegistered(fid: String) {
        getSharedPreferences("ap_fcm_test", MODE_PRIVATE).edit().putString("fid", fid).apply()
    }

    override fun onUnregistered(fid: String) {
        val prefs = getSharedPreferences("ap_fcm_test", MODE_PRIVATE)
        if (prefs.getString("fid", null) == fid) prefs.edit().clear().apply()
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val signal = PushSignal.decode(message.from, message.data, message.notification != null) ?: return
        val notices = OperationNotifications(this)
        notices.createChannel()
        if (!notices.enabled()) return
        val jobs = getSystemService(JobScheduler::class.java) ?: return
        val probe = signal == PushSignal.PING
        val id = if (probe) 34003 else 34002
        if (!probe && jobs.allPendingJobs.any { it.id == id }) return
        val service = if (probe) TestProbeJob::class.java else TestWakeJob::class.java
        val job = JobInfo.Builder(id, ComponentName(this,service))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(0)
        if (probe) job.setExtras(android.os.PersistableBundle().apply { putString("probe",message.data["probe"]) })
        jobs.schedule(job.build())
    }
}

class TestProbeJob : NewsJob()

// Keep the one-shot job lifecycle separate from the periodic job. Both use NewsClient.queue.
class TestWakeJob : NewsJob()
