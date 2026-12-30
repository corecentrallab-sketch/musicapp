package expo.modules.notesnapshare

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.core.content.FileProvider
import expo.modules.core.errors.InvalidArgumentException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * NoteSnap's own share hand-over (vc77 item 1).
 *
 * WHY THIS EXISTS. expo-sharing 13.0.1 sets only EXTRA_STREAM +
 * FLAG_GRANT_READ_URI_PERMISSION, never sets ClipData, and grants the read
 * permission to the CHOPPER intent's resolved activities — so Gmail received
 * the content:// URI without a ClipData carrier and without an explicit read
 * grant to com.google.android.gm, and could not re-read the file when it
 * opened the attachment (AUDIT-GMAIL-PDF-SHARE-2026-12-30.md §2.3-2.4).
 *
 * Here: the send intent carries ClipData.newUri(...) and the read flag, the
 * grant goes to every resolved ACTION_SEND target, and com.google.android.gm
 * gets an explicit grant guarded so a device without Gmail never throws
 * PackageManager.NameNotFoundException. The chooser keeps the read flag.
 */
class NoteSnapShareModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("NoteSnapShare")

    AsyncFunction("shareFile") { fileUri: String, mimeType: String, dialogTitle: String ->
      val ctx = context
      val uri = Uri.parse(fileUri)
      if ("file" != uri.scheme) {
        throw InvalidArgumentException("Only local file URLs are supported (expected scheme to be 'file', got '" + uri.scheme + "').")
      }
      val path = uri.path
        ?: throw InvalidArgumentException("Path component of the URL to share cannot be null.")
      val file = File(path)
      val contentUri = FileProvider.getUriForFile(
        ctx,
        ctx.applicationInfo.packageName + ".notesnap.fileprovider",
        file
      )

      val sendIntent = Intent(Intent.ACTION_SEND).apply {
        setType(mimeType)
        setTypeAndNormalize(mimeType)
        putExtra(Intent.EXTRA_STREAM, contentUri)
        setClipData(ClipData.newUri(ctx.contentResolver, "NoteSnap share", contentUri))
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }

      // Grant the read permission to the RESOLVED ACTION_SEND targets (never the chooser).
      val resInfoList = ctx.packageManager.queryIntentActivities(
        sendIntent,
        PackageManager.MATCH_DEFAULT_ONLY
      )
      resInfoList.forEach { info ->
        ctx.grantUriPermission(
          info.activityInfo.packageName,
          contentUri,
          Intent.FLAG_GRANT_READ_URI_PERMISSION
        )
      }

      // Belt-and-braces: Gmail gets the read grant explicitly. Guarded so a device
      // without Gmail installed never throws NameNotFoundException.
      try {
        ctx.grantUriPermission(
          "com.google.android.gm",
          contentUri,
          Intent.FLAG_GRANT_READ_URI_PERMISSION
        )
      } catch (missing: PackageManager.NameNotFoundException) {
        // Gmail is not installed — the resolved targets above still hold the grant.
      }

      val chooser = Intent.createChooser(sendIntent, dialogTitle)
      chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      appContext.throwingActivity.startActivity(chooser)
    }
  }
}
