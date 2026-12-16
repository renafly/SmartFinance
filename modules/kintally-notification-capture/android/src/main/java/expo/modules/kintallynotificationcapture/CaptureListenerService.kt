package expo.modules.kintallynotificationcapture

import android.app.Notification
import android.content.ComponentName
import android.content.pm.ApplicationInfo
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class CaptureListenerService : NotificationListenerService() {
  // shortcut: in-memory, so a repost after a process restart is logged twice; harmless for sample collection, persist it once captures become transactions.
  private val recent = LinkedHashSet<String>()

  override fun onListenerConnected() {
    instance = this
    CaptureStore(this).connectedAt = System.currentTimeMillis()
    captureTray()
  }

  override fun onListenerDisconnected() {
    instance = null
    requestRebind(ComponentName(this, CaptureListenerService::class.java))
  }

  override fun onDestroy() {
    instance = null
    super.onDestroy()
  }

  /** Bank notifications already in the tray (posted before access was granted or the bank was picked) go through the same path. */
  fun captureTray() {
    runCatching { activeNotifications }.getOrNull()?.forEach(::onNotificationPosted)
  }

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    val store = CaptureStore(this)
    val notification = sbn.notification
    val groupSummary = notification.flags and Notification.FLAG_GROUP_SUMMARY != 0
    when (CaptureFilter.decide(sbn.packageName, store.allowedPackages, sbn.isOngoing, groupSummary)) {
      Decision.IGNORE -> Unit
      Decision.RECORD_PACKAGE_ONLY -> store.recordSeen(sbn.packageName, labelOf(notification))
      Decision.CAPTURE -> {
        val extras = notification.extras
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
        val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString()
        if (!recent.add(CaptureFilter.dedupeKey(sbn.key, notification.`when`, title, text))) return
        if (recent.size > 200) recent.remove(recent.first())
        store.recordSeen(sbn.packageName, labelOf(notification))
        if (store.append(sbn.packageName, title, text, sbn.postTime, sbn.key)) CaptureSync.enqueue(this)
      }
    }
  }

  // The posting app's info travels on the notification, so no package-visibility (QUERY_ALL_PACKAGES) is needed.
  private fun labelOf(notification: Notification): String? = runCatching {
    @Suppress("DEPRECATION")
    (notification.extras.getParcelable<ApplicationInfo>("android.appInfo"))?.loadLabel(packageManager)?.toString()
  }.getOrNull()

  companion object {
    /** The connected listener, so the module can re-read the tray when a bank is added. */
    @Volatile var instance: CaptureListenerService? = null
  }
}
