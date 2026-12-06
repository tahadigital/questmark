package com.questmark.app

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.util.Calendar

class StreakReminderReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != StreakReminderScheduler.ACTION_STREAK_REMINDER) {
            return
        }

        val appCtx = context.applicationContext
        val prefs = appCtx.getSharedPreferences(StreakReminderScheduler.PREFS_NAME, Context.MODE_PRIVATE)
        if (!prefs.getBoolean(StreakReminderScheduler.KEY_ENABLED, false)) {
            return
        }

        val hour = prefs.getInt(StreakReminderScheduler.KEY_HOUR, 19).coerceIn(0, 23)
        val minute = prefs.getInt(StreakReminderScheduler.KEY_MINUTE, 30).coerceIn(0, 59)
        val fallbackTitle = appCtx.getString(R.string.notification_streak_default_title)
        val fallbackBody = appCtx.getString(R.string.notification_streak_default_body)
        val title = prefs.getString(StreakReminderScheduler.KEY_TITLE, null)
            ?.takeIf { it.isNotBlank() } ?: fallbackTitle
        val body = prefs.getString(StreakReminderScheduler.KEY_BODY, null)
            ?.takeIf { it.isNotBlank() } ?: fallbackBody

        // Schedule tomorrow's occurrence cleanly before posting today's reminder
        StreakReminderScheduler.scheduleNextDay(appCtx, hour, minute)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                appCtx,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                return
            }
        }

        val notificationManager = NotificationManagerCompat.from(appCtx)
        if (!notificationManager.areNotificationsEnabled()) {
            return
        }

        StreakReminderScheduler.ensureChannel(appCtx)

        val tapIntent = Intent(appCtx, MainActivity::class.java).apply {
            action = MainActivity.ACTION_OPEN_ROUTE
            putExtra(MainActivity.EXTRA_ROUTE, "#/review")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
        }

        val tapPendingIntent = PendingIntent.getActivity(
            appCtx,
            StreakReminderScheduler.NOTIFICATION_TAP_REQUEST_CODE,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notification = NotificationCompat.Builder(appCtx, StreakReminderScheduler.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_launcher_monochrome)
            .setColor(Color.parseColor("#2F7A6B"))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(tapPendingIntent)
            .build()

        try {
            notificationManager.notify(StreakReminderScheduler.NOTIFICATION_ID, notification)
        } catch (e: SecurityException) {
            Log.w(StreakReminderScheduler.TAG, "Notification permission rejected at post time", e)
        } catch (e: Exception) {
            Log.w(StreakReminderScheduler.TAG, "Failed to post streak reminder notification", e)
        }
    }
}

object StreakReminderScheduler {
    const val TAG = "QuestmarkStreakAlarm"
    const val CHANNEL_ID = "questmark_streak_reminders"
    const val PREFS_NAME = "qm_streak_reminders"
    const val ACTION_STREAK_REMINDER = "com.questmark.app.ACTION_STREAK_REMINDER"

    const val KEY_ENABLED = "enabled"
    const val KEY_HOUR = "hour"
    const val KEY_MINUTE = "minute"
    const val KEY_TITLE = "title"
    const val KEY_BODY = "body"

    const val ALARM_REQUEST_CODE = 4001
    const val NOTIFICATION_TAP_REQUEST_CODE = 4002
    const val NOTIFICATION_ID = 4001

    private const val MAX_TITLE_CHARS = 120
    private const val MAX_BODY_CHARS = 320

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val appCtx = context.applicationContext
        val manager = appCtx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val channel = NotificationChannel(
            CHANNEL_ID,
            appCtx.getString(R.string.notification_channel_streak_name),
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
            description = appCtx.getString(R.string.notification_channel_streak_desc)
            enableVibration(true)
        }
        manager.createNotificationChannel(channel)
    }

    fun schedule(
        context: Context,
        hour: Int,
        minute: Int,
        title: String,
        body: String,
    ): Boolean {
        val appCtx = context.applicationContext
        val safeHour = hour.coerceIn(0, 23)
        val safeMinute = minute.coerceIn(0, 59)
        val fallbackTitle = appCtx.getString(R.string.notification_streak_default_title)
        val fallbackBody = appCtx.getString(R.string.notification_streak_default_body)
        val safeTitle = sanitizeText(title, MAX_TITLE_CHARS).ifBlank { fallbackTitle }
        val safeBody = sanitizeText(body, MAX_BODY_CHARS).ifBlank { fallbackBody }

        appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ENABLED, true)
            .putInt(KEY_HOUR, safeHour)
            .putInt(KEY_MINUTE, safeMinute)
            .putString(KEY_TITLE, safeTitle)
            .putString(KEY_BODY, safeBody)
            .apply()

        ensureChannel(appCtx)

        val triggerAtMs = computeNextTriggerMs(safeHour, safeMinute, forceTomorrow = false)
        return setInexactAlarm(appCtx, triggerAtMs)
    }

    fun scheduleNextDay(context: Context, hour: Int, minute: Int): Boolean {
        val appCtx = context.applicationContext
        val safeHour = hour.coerceIn(0, 23)
        val safeMinute = minute.coerceIn(0, 59)
        val triggerAtMs = computeNextTriggerMs(safeHour, safeMinute, forceTomorrow = true)
        return setInexactAlarm(appCtx, triggerAtMs)
    }

    fun cancel(context: Context) {
        val appCtx = context.applicationContext
        appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ENABLED, false)
            .apply()

        val alarmManager = appCtx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
        val existing = PendingIntent.getBroadcast(
            appCtx,
            ALARM_REQUEST_CODE,
            buildAlarmIntent(appCtx),
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE,
        )
        if (existing != null) {
            alarmManager?.cancel(existing)
            existing.cancel()
        }

        try {
            NotificationManagerCompat.from(appCtx).cancel(NOTIFICATION_ID)
        } catch (_: Exception) {
            // Ignore notification cancel failure
        }
    }

    private fun setInexactAlarm(context: Context, triggerAtMs: Long): Boolean {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return false
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            ALARM_REQUEST_CODE,
            buildAlarmIntent(context),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return try {
            alarmManager.cancel(pendingIntent)
            // Battery-friendly inexact Doze-safe alarm requiring zero SCHEDULE_EXACT_ALARM permission
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pendingIntent)
            true
        } catch (e: SecurityException) {
            Log.w(TAG, "Unable to schedule streak reminder alarm", e)
            false
        } catch (e: Exception) {
            Log.w(TAG, "Unexpected failure scheduling streak reminder alarm", e)
            false
        }
    }

    private fun buildAlarmIntent(context: Context): Intent {
        return Intent(context, StreakReminderReceiver::class.java).apply {
            action = ACTION_STREAK_REMINDER
        }
    }

    private fun computeNextTriggerMs(hour: Int, minute: Int, forceTomorrow: Boolean): Long {
        val nowMs = System.currentTimeMillis()
        val cal = Calendar.getInstance().apply {
            timeInMillis = nowMs
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (forceTomorrow) {
            cal.add(Calendar.DAY_OF_YEAR, 1)
            while (cal.timeInMillis <= nowMs + 60_000L) {
                cal.add(Calendar.DAY_OF_YEAR, 1)
            }
        } else if (cal.timeInMillis <= nowMs + 5_000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1)
        }
        return cal.timeInMillis
    }

    private fun sanitizeText(raw: String, maxChars: Int): String {
        val cleaned = raw
            .replace(Regex("[\\p{Cntrl}&&[^\\t\\n\\r]]"), "")
            .replace(Regex("[\\r\\n]+"), " ")
            .trim()
        return if (cleaned.length > maxChars) cleaned.substring(0, maxChars).trimEnd() else cleaned
    }
}
