package expo.modules.kintallynotificationcapture

import android.content.Context
import org.json.JSONObject
import java.io.File

/** App-private storage. The log lives in noBackupFilesDir, so it is never included in Auto Backup. */
class CaptureStore(context: Context) {
  private val prefs = context.getSharedPreferences("kintally_notification_capture", Context.MODE_PRIVATE)
  private val file = File(context.noBackupFilesDir, "notification-capture.jsonl")

  var allowedPackages: Set<String>
    get() = prefs.getStringSet(KEY_ALLOWED, null)?.toSet() ?: emptySet()
    set(value) = prefs.edit().putStringSet(KEY_ALLOWED, value).apply()

  /** Most recent first. */
  val seenPackages: List<String>
    get() = prefs.getString(KEY_SEEN, "").orEmpty().split('\n').filter { it.isNotEmpty() }

  var connectedAt: Long?
    get() = prefs.getLong(KEY_CONNECTED_AT, 0L).takeIf { it > 0 }
    set(value) = prefs.edit().putLong(KEY_CONNECTED_AT, value ?: 0L).apply()

  var lastEventAt: Long?
    get() = prefs.getLong(KEY_LAST_EVENT_AT, 0L).takeIf { it > 0 }
    set(value) = prefs.edit().putLong(KEY_LAST_EVENT_AT, value ?: 0L).apply()

  /** The app's display name, as last seen on one of its notifications; falls back to the package name. */
  fun labelOf(pkg: String): String = prefs.getString(KEY_LABEL_PREFIX + pkg, null) ?: pkg

  fun recordSeen(pkg: String, label: String? = null) {
    if (!label.isNullOrBlank() && prefs.getString(KEY_LABEL_PREFIX + pkg, null) != label) {
      prefs.edit().putString(KEY_LABEL_PREFIX + pkg, label).apply()
    }
    val seen = seenPackages
    if (seen.firstOrNull() == pkg) return
    val next = (listOf(pkg) + (seen - pkg)).take(MAX_SEEN)
    prefs.edit().putString(KEY_SEEN, next.joinToString("\n")).apply()
  }

  /** False when this notification (`key|postedAt`) is already in the log, e.g. re-read from the tray after a reconnect. */
  fun append(packageName: String, title: String?, text: String?, postedAt: Long, key: String): Boolean = synchronized(LOCK) {
    val lines = readLines()
    if (lines.any { idOf(it) == "$key|$postedAt" }) return false
    val entry = JSONObject()
      .put("packageName", packageName)
      .put("title", title ?: "")
      .put("text", text ?: "")
      .put("postedAt", postedAt)
      .put("key", key)
    write(CaptureFilter.trimToLast(lines + entry.toString(), MAX_ENTRIES))
    lastEventAt = postedAt
    true
  }

  /** Removes entries by `key|postedAt` once the app has parsed them, so raw bank text does not linger. */
  fun remove(ids: Set<String>) = synchronized(LOCK) {
    write(readLines().filterNot { idOf(it) in ids })
  }

  private fun idOf(line: String): String? =
    runCatching { JSONObject(line).let { "${it.getString("key")}|${it.getLong("postedAt")}" } }.getOrNull()

  private fun write(lines: List<String>) {
    val tmp = File(file.parentFile, "${file.name}.tmp")
    tmp.writeText(if (lines.isEmpty()) "" else lines.joinToString("\n", postfix = "\n"))
    tmp.renameTo(file)
  }

  fun read(): List<Map<String, Any>> = synchronized(LOCK) {
    readLines().mapNotNull { line ->
      runCatching {
        val o = JSONObject(line)
        mapOf(
          "packageName" to o.getString("packageName"),
          "title" to o.optString("title"),
          "text" to o.optString("text"),
          "postedAt" to o.getLong("postedAt").toDouble(),
          "key" to o.optString("key"),
        )
      }.getOrNull()
    }
  }

  fun clear() = synchronized(LOCK) {
    file.delete()
    prefs.edit().remove(KEY_SEEN).apply()
  }

  private fun readLines(): List<String> = if (file.exists()) file.readLines().filter { it.isNotBlank() } else emptyList()

  companion object {
    private val LOCK = Any()
    private const val KEY_ALLOWED = "allowedPackages"
    private const val KEY_SEEN = "seenPackages"
    private const val KEY_CONNECTED_AT = "connectedAt"
    private const val KEY_LAST_EVENT_AT = "lastEventAt"
    private const val KEY_LABEL_PREFIX = "label:"
    // About two months of bank notifications for parser sampling (~300 bytes each, under 1 MB).
    const val MAX_ENTRIES = 2000
    const val MAX_SEEN = 50
  }
}
