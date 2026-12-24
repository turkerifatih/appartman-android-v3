package com.appartman.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

internal class OperationNotifications(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val channel = "appartman_operations"
    private val events = mapOf(
        "test" to "Deneme bildirimi başarıyla ulaştı. Bu işlem kayıtlarınızı değiştirmez.",
        "dues" to "Otomatik borçlandırma ve tahsilat işlemleri tamamlandı.",
        "fees" to "Gecikme tazminatları güncellendi.",
        "backup" to "Otomatik yedeğiniz kaydedildi.",
        "backup_failed" to "Otomatik yedek alınamadı. Yedek klasörünüzü kontrol edin.",
        "attention" to "Bazı otomatik işlemler tamamlanamadı. Ayrıntıları uygulamada inceleyin."
    )
    fun createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            manager?.createNotificationChannel(NotificationChannel(channel, "Yapı işlemleri", NotificationManager.IMPORTANCE_DEFAULT))
        }
    }

    fun needsPermission() = Build.VERSION.SDK_INT >= 33 &&
        context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED

    fun enabled() = !needsPermission() && NotificationManagerCompat.from(context).areNotificationsEnabled() &&
        (Build.VERSION.SDK_INT < 26 || manager?.getNotificationChannel(channel)?.importance != NotificationManager.IMPORTANCE_NONE)

    fun openSettings() {
        val intent = if (Build.VERSION.SDK_INT >= 26)
            Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName)
        else Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            android.net.Uri.parse("package:" + context.packageName))
        if (intent.resolveActivity(context.packageManager) != null) context.startActivity(intent)
    }

    fun post(event: String) {
        val message = events[event] ?: return
        val title = when (event) {
            "test" -> "Deneme bildirimi"
            "dues" -> "Aidat işlemleri"
            "fees" -> "Gecikme tazminatı"
            "backup", "backup_failed" -> "Otomatik yedek"
            else -> "İşlem özeti"
        }
        postMessage(title, message, if (event == "test") 343 else if (event.startsWith("backup")) 341 else 342)
    }

    fun postMessage(title: String, message: String, id: Int, news: String? = null): Boolean {
        if (!enabled()) return false
        val intent = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        if (news != null) intent.putExtra("news", news)
        val open = PendingIntent.getActivity(context, id, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val logo = BitmapFactory.decodeResource(context.resources, R.drawable.notification_building)
        val picture = Bitmap.createBitmap(logo.width, logo.height, Bitmap.Config.ARGB_8888)
        Canvas(picture).apply {
            drawColor(0xFF17263E.toInt())
            drawBitmap(logo, 0f, 0f, null)
        }
        val notification = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setLargeIcon(picture).setContentTitle(title).setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(open).setAutoCancel(true).setOnlyAlertOnce(true).build()
        return try {
            val service = manager ?: return false
            service.notify(news, id, notification)
            true
        } catch (_: SecurityException) { false }
    }
}
