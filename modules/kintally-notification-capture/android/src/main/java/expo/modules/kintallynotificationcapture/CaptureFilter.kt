package expo.modules.kintallynotificationcapture

enum class Decision { CAPTURE, RECORD_PACKAGE_ONLY, IGNORE }

/** Pure decisions, kept free of Android types so they run as plain JVM unit tests. */
object CaptureFilter {
  /** Content of non-allowlisted apps is never read: only their package name may be recorded. */
  fun decide(pkg: String, allowed: Set<String>, ongoing: Boolean, groupSummary: Boolean): Decision = when {
    pkg !in allowed -> Decision.RECORD_PACKAGE_ONLY
    ongoing || groupSummary -> Decision.IGNORE
    else -> Decision.CAPTURE
  }

  // `whenMs` keeps a second identical purchase when a bank reuses the same notification id.
  fun dedupeKey(key: String, whenMs: Long, title: String?, text: String?) = "$key|$whenMs|${title.orEmpty()}|${text.orEmpty()}"

  fun <T> trimToLast(items: List<T>, max: Int): List<T> = if (items.size <= max) items else items.takeLast(max)
}
