package app.terrapage

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : Activity() {

    private lateinit var web: WebView
    private val ui = Handler(Looper.getMainLooper())

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.setBackgroundDrawable(ColorDrawable(Color.BLACK))
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        web = WebView(this)
        web.setBackgroundColor(Color.BLACK)
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        web.isVerticalScrollBarEnabled = false
        web.isHorizontalScrollBarEnabled = false
        web.overScrollMode = View.OVER_SCROLL_NEVER

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            builtInZoomControls = false
            displayZoomControls = false
            setSupportZoom(false)
            mediaPlaybackRequiresUserGesture = true
            cacheMode = WebSettings.LOAD_DEFAULT
            textZoom = 100
        }

        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                view?.setBackgroundColor(Color.BLACK)
            }
        }
        web.addJavascriptInterface(Bridge(), "CanvasDesk")
        web.loadUrl("file:///android_asset/index.html")

        setContentView(
            web,
            ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        hideBars()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideBars()
    }

    override fun onResume() {
        super.onResume()
        hideBars()
    }

    @Suppress("DEPRECATION")
    private fun hideBars() {
        val flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
            View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_FULLSCREEN or
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        window.decorView.systemUiVisibility = flags
        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        web.evaluateJavascript(
            "(function(){try{return window.AndroidBack?window.AndroidBack():false}catch(e){return false}})()"
        ) { value ->
            if (value != "true") {
                finish()
            }
        }
    }

    inner class Bridge {
        @JavascriptInterface
        fun savePng(dataUrl: String, name: String) {
            savePngAsync(dataUrl, name)
        }

        @JavascriptInterface
        fun exitApp() {
            ui.post { finish() }
        }

        /* The page runs from file://, so a plain fetch can be blocked. This bridge posts
           the request on a background thread and hands the answer back to the page.
           The key comes from the build (BuildConfig.GROQ_KEY), never from the page. */
        @JavascriptInterface
        fun aiChat(payload: String, id: String) {
            val key = BuildConfig.GROQ_KEY
            if (key.isBlank()) {
                ui.post {
                    web.evaluateJavascript(
                        "window.__aiCb&&window.__aiCb(${JSONObject.quote(id)},-2,\"\")",
                        null
                    )
                }
                return
            }
            Thread {
                var status = 0
                var body = ""
                try {
                    val conn = URL("https://api.groq.com/openai/v1/chat/completions")
                        .openConnection() as HttpURLConnection
                    conn.requestMethod = "POST"
                    conn.connectTimeout = 15000
                    conn.readTimeout = 90000
                    conn.doOutput = true
                    conn.setRequestProperty("Content-Type", "application/json")
                    conn.setRequestProperty("Authorization", "Bearer " + key)
                    conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                    status = conn.responseCode
                    val stream = if (status in 200..299) conn.inputStream else conn.errorStream
                    body = stream?.bufferedReader()?.use { it.readText() } ?: ""
                    conn.disconnect()
                } catch (e: Throwable) {
                    status = 0
                    body = ""
                }
                val s = status
                val b = body
                ui.post {
                    web.evaluateJavascript(
                        "window.__aiCb&&window.__aiCb(${JSONObject.quote(id)},$s,${JSONObject.quote(b)})",
                        null
                    )
                }
            }.start()
        }
    }

    private fun savePngAsync(dataUrl: String, name: String) {
        Thread {
            var message = "Saved to Pictures"
            try {
                val comma = dataUrl.indexOf(',')
                if (comma < 0) throw IllegalArgumentException("bad data")
                val bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
                val safe = name.replace(Regex("[^A-Za-z0-9._-]"), "_")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Images.Media.DISPLAY_NAME, safe)
                        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                        put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/TerraPage")
                        put(MediaStore.Images.Media.IS_PENDING, 1)
                    }
                    val uri = contentResolver.insert(
                        MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values
                    ) ?: throw IllegalStateException("no uri")
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                        ?: throw IllegalStateException("no stream")
                    values.clear()
                    values.put(MediaStore.Images.Media.IS_PENDING, 0)
                    contentResolver.update(uri, values, null, null)
                } else {
                    val dir = File(getExternalFilesDir(null), "exports")
                    if (!dir.exists()) dir.mkdirs()
                    val file = File(dir, safe)
                    FileOutputStream(file).use { it.write(bytes) }
                    message = "Opening share sheet"
                    ui.post { sharePng(file) }
                }
            } catch (e: Throwable) {
                message = "Could not save"
            }
            val m = message
            ui.post {
                web.evaluateJavascript("window.exportDone&&exportDone(${JSONObject.quote(m)})", null)
            }
        }.start()
    }

    private fun sharePng(file: File) {
        try {
            val uri = Uri.parse("content://$packageName.png/" + Uri.encode(file.name))
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(send, "Share PNG"))
        } catch (e: Throwable) {
            // Nothing else to try offline.
        }
    }
}
