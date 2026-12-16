package expo.modules.kintallynotificationcapture

import android.app.Notification
import android.content.ComponentName
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class CaptureListenerService : NotificationListenerService() {
  // shortcut: in-memory, so a repost after a process restart is logged twice; harmless for sample collection, persist it once captures become transactions.
  private val recent = LinkedHashSet<String>()

  override fun onListenerConnected() {
    CaptureStore(this).connectedAt = System.currentTimeMillis()
  }

  override fun onListenerDisconnected() {
    requestRebind(ComponentName(this, CaptureListenerService::class.java))
  }

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    val store = CaptureStore(this)
    val notification = sbn.notification
    val groupSummary = notification.flags and Notification.FLAG_GROUP_SUMMARY != 0
    when (CaptureFilter.decide(sbn.packageName, store.allowedPackages, sbn.isOngoing, groupSummary)) {
      Decision.IGNORE -> Unit
      Decision.RECORD_PACKAGE_ONLY -> store.recordSeen(sbn.packageName)
      Decision.CAPTURE -> {
        val extras = notification.extras
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
        val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString()
        if (!recent.add(CaptureFilter.dedupeKey(sbn.key, notification.`when`, title, text))) return
        if (recent.size > 200) recent.remove(recent.first())
        store.recordSeen(sbn.packageName)
        store.append(sbn.packageName, title, text, sbn.postTime, sbn.key)
        CaptureSync.enqueue(this)
      }
    }
  }
}
