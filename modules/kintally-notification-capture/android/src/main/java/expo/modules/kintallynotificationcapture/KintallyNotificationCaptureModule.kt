package expo.modules.kintallynotificationcapture

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class KintallyNotificationCaptureModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  private val store: CaptureStore
    get() = CaptureStore(context)

  override fun definition() = ModuleDefinition {
    Name("KintallyNotificationCapture")

    Function("isAccessGranted") { isAccessGranted() }

    Function("openAccessSettings") {
      setListenerEnabled(true)
      context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    Function("getAllowedPackages") { store.allowedPackages.sorted() }

    Function("setAllowedPackages") { packages: List<String> ->
      val added = packages.toSet() - store.allowedPackages
      store.allowedPackages = packages.toSet()
      // A newly picked bank may already have notifications in the tray.
      if (added.isNotEmpty()) CaptureListenerService.instance?.captureTray()
      // Nothing allowlisted (e.g. "Turn off"): stop the listener so it no longer even records which apps notify.
      if (packages.isEmpty()) setListenerEnabled(false)
    }

    Function("getSeenPackages") { store.seenPackages.map { mapOf("packageName" to it, "label" to store.labelOf(it)) } }

    Function("getStatus") {
      val s = store
      mapOf(
        "accessGranted" to isAccessGranted(),
        "connectedAt" to s.connectedAt?.toDouble(),
        "lastEventAt" to s.lastEventAt?.toDouble(),
        "captured" to s.read().size,
      )
    }

    Function("readCaptured") { store.read() }

    Function("clearCaptured") { store.clear() }

    Function("removeCaptured") { ids: List<String> -> store.remove(ids.toSet()) }
  }

  private fun setListenerEnabled(enabled: Boolean) {
    context.packageManager.setComponentEnabledSetting(
      ComponentName(context, CaptureListenerService::class.java),
      if (enabled) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP,
    )
  }

  private fun isAccessGranted(): Boolean {
    val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
    val me = ComponentName(context, CaptureListenerService::class.java).flattenToString()
    return enabled.split(':').contains(me)
  }
}
