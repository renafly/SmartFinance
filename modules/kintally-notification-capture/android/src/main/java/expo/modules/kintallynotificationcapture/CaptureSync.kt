package expo.modules.kintallynotificationcapture

import android.content.Context
import android.content.Intent
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import java.util.concurrent.TimeUnit

/** Uploads captures without the app open: listener → WorkManager job → Headless JS task (runCaptureSync in TS). */
object CaptureSync {
  const val WORK_NAME = "kintally-capture-sync"
  // Must match CAPTURE_SYNC_TASK in src/features/notification-capture/background.ts and index.js.
  const val TASK_NAME = "KintallyCaptureSync"

  fun enqueue(context: Context) {
    val request = OneTimeWorkRequestBuilder<CaptureSyncWorker>()
      .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
      // Batches the several notifications one payment often produces (bank + MB WAY) into one run.
      .setInitialDelay(30, TimeUnit.SECONDS)
      .build()
    // KEEP: a job already waiting will pick up this capture too.
    WorkManager.getInstance(context).enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.KEEP, request)
  }
}

class CaptureSyncWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    // shortcut: starting a service from a worker can be refused by Android's background limits; verify on a device and fall back to a dataSync foreground worker if it is.
    applicationContext.startService(Intent(applicationContext, CaptureSyncTaskService::class.java))
    HeadlessJsTaskService.acquireWakeLockNow(applicationContext)
    return Result.success()
  }
}

class CaptureSyncTaskService : HeadlessJsTaskService() {
  // allowedInForeground: the upload is idempotent (unique capture id), so running next to the open app is harmless.
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
    HeadlessJsTaskConfig(CaptureSync.TASK_NAME, Arguments.createMap(), 60_000, true)
}
