package app.terrapage

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.RectF
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.io.DataOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : Activity() {

    private lateinit var web: WebView
    private lateinit var inkView: NativeInkView
    private val ui = Handler(Looper.getMainLooper())
    @Volatile private var uiRects: List<RectF> = emptyList()

    /* Google Lens card: a second WebView over the left card area. */
    private var lensRoot: FrameLayout? = null
    private var lensCard: FrameLayout? = null
    private var lensBody: FrameLayout? = null
    private var lensWeb: WebView? = null
    private var lensLoading: View? = null
    private var lensError: View? = null
    private var lensErrorText: TextView? = null
    private var lensToken = 0
    private var lensData = ""

    companion object {
        private const val LENS_UA =
            "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 " +
                "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
        private const val PREFS = "terrapage_private"
        private const val API_KEY = "groq_api_key"
    }

    private fun prefs() = getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.setBackgroundDrawable(ColorDrawable(Color.BLACK))
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        inkView = NativeInkView(
            context = this,
            storage = NativeInkStorage(this),
            onStateChanged = { stateJson ->
                ui.post {
                    if (::web.isInitialized) {
                        web.evaluateJavascript(
                            "window.__nativeInkState&&window.__nativeInkState(${stateJson})",
                            null,
                        )
                    }
                }
            },
            onDrawingActive = { active ->
                ui.post {
                    if (::web.isInitialized) {
                        web.evaluateJavascript(
                            "window.__nativeInkActive&&window.__nativeInkActive($active)",
                            null,
                        )
                    }
                }
            },
        )

        web = WebView(this)
        web.setBackgroundColor(Color.TRANSPARENT)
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
            /* Local asset page: do not keep a web cache for it. */
            cacheMode = WebSettings.LOAD_NO_CACHE
            textZoom = 100
        }

        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                view?.setBackgroundColor(Color.TRANSPARENT)
            }

            /* The canvas is a local asset page. Keep every navigation inside it. */
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val u = request?.url?.toString() ?: return true
                return !u.startsWith("file:///android_asset/")
            }

            @Suppress("DEPRECATION")
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                return url == null || !url.startsWith("file:///android_asset/")
            }
        }
        web.addJavascriptInterface(Bridge(), "CanvasDesk")
        web.loadUrl("file:///android_asset/index.html")

        val root = TouchRouterFrameLayout(this)
        root.addView(
            inkView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        root.addView(
            web,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        buildLensCard(root)
        setContentView(
            root,
            ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        val decor = window.decorView
        decor.setOnApplyWindowInsetsListener { v, insets ->
            applySystemGestureInsets(insets)
            v.onApplyWindowInsets(insets)
        }
        decor.rootWindowInsets?.let { applySystemGestureInsets(it) }
        hideBars()
    }

    /** Keep system-bar / gesture-nav swipes from painting a stroke on the canvas. */
    @Suppress("DEPRECATION")
    private fun applySystemGestureInsets(insets: WindowInsets) {
        var left = 0
        var top = 0
        var right = 0
        var bottom = 0
        var barTop = 0
        var barBottom = 0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val g = insets.getInsets(WindowInsets.Type.systemGestures())
            val m = insets.getInsets(WindowInsets.Type.mandatorySystemGestures())
            val b = insets.getInsets(WindowInsets.Type.systemBars())
            left = maxOf(g.left, m.left)
            top = maxOf(g.top, m.top)
            right = maxOf(g.right, m.right)
            bottom = maxOf(g.bottom, m.bottom)
            barTop = b.top
            barBottom = b.bottom
        } else {
            val g = insets.systemGestureInsets
            val m = insets.mandatorySystemGestureInsets
            val b = insets.systemWindowInsets
            left = maxOf(g.left, m.left)
            top = maxOf(g.top, m.top)
            right = maxOf(g.right, m.right)
            bottom = maxOf(g.bottom, m.bottom)
            barTop = b.top
            barBottom = b.bottom
        }
        inkView.setGestureBands(left, top + barTop, right, bottom + barBottom)
        /* If the bars appeared mid-stroke, drop whatever ink was already laid down. */
        if (barTop > 0 || barBottom > 0) inkView.cancelActiveInput()
    }

    /** Routes touches inside floating WebView UI / Lens card to them, and all empty-canvas touches straight to NativeInkView. */
    private inner class TouchRouterFrameLayout(context: Context) : FrameLayout(context) {
        private var target: View? = null

        override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
            if (ev.actionMasked == MotionEvent.ACTION_DOWN) {
                val x = ev.x
                val y = ev.y
                val lc = lensCard
                target = when {
                    lc != null && lc.visibility == View.VISIBLE &&
                        x >= lc.left && x <= lc.right && y >= lc.top && y <= lc.bottom -> lc
                    uiRects.any { it.contains(x, y) } -> web
                    else -> inkView
                }
            }
            val current = target
            val handled = if (current === inkView) {
                inkView.dispatchTouchEvent(ev)
            } else {
                super.dispatchTouchEvent(ev)
            }
            if (ev.actionMasked == MotionEvent.ACTION_UP || ev.actionMasked == MotionEvent.ACTION_CANCEL) {
                target = null
            }
            return handled
        }
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density + 0.5f).toInt()
    private fun dpF(v: Float): Int = (v * resources.displayMetrics.density + 0.5f).toInt()

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    private fun buildLensCard(root: FrameLayout) {
        val dm = resources.displayMetrics

        val card = FrameLayout(this)
        val bg = GradientDrawable()
        bg.cornerRadius = dp(26).toFloat()
        bg.setColor(Color.parseColor("#1E1E21"))
        bg.setStroke(maxOf(1, dpF(0.5f)), 0x33FFFFFF)
        card.background = bg
        card.clipToOutline = true
        card.elevation = dp(18).toFloat()
        card.visibility = View.GONE

        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL

        val head = LinearLayout(this)
        head.orientation = LinearLayout.HORIZONTAL
        head.gravity = Gravity.CENTER_VERTICAL
        head.setPadding(dp(16), dp(8), dp(6), dp(8))

        val title = TextView(this)
        title.text = "Google Lens"
        title.textSize = 15f
        title.setTextColor(Color.parseColor("#F2F3F6"))
        title.layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)

        val close = TextView(this)
        close.text = "✕"
        close.textSize = 18f
        close.gravity = Gravity.CENTER
        close.setTextColor(Color.parseColor("#CFD3DA"))
        close.layoutParams = LinearLayout.LayoutParams(dp(38), dp(38))
        close.setOnClickListener { closeLensCard() }

        head.addView(title)
        head.addView(close)
        col.addView(head, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        val div = View(this)
        div.setBackgroundColor(0x1CFFFFFF)
        col.addView(div, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, maxOf(1, dpF(0.5f))))

        val body = FrameLayout(this)
        col.addView(body, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        lensBody = body

        val loading = LinearLayout(this)
        loading.orientation = LinearLayout.VERTICAL
        loading.gravity = Gravity.CENTER
        loading.addView(ProgressBar(this))
        val think = TextView(this)
        think.text = "Thinking…"
        think.textSize = 14f
        think.setTextColor(Color.parseColor("#C9CED8"))
        think.setPadding(0, dp(10), 0, 0)
        think.gravity = Gravity.CENTER
        loading.addView(think)
        body.addView(loading, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        val errBox = LinearLayout(this)
        errBox.orientation = LinearLayout.VERTICAL
        errBox.gravity = Gravity.CENTER
        errBox.setPadding(dp(20), dp(20), dp(20), dp(20))
        errBox.visibility = View.GONE
        val errText = TextView(this)
        errText.textSize = 14f
        errText.setTextColor(Color.parseColor("#C9CED8"))
        errText.gravity = Gravity.CENTER
        errBox.addView(errText)

        val retry = TextView(this)
        retry.text = "Retry"
        retry.textSize = 14f
        retry.gravity = Gravity.CENTER
        retry.setTextColor(Color.parseColor("#16181C"))
        retry.setPadding(dp(22), dp(10), dp(22), dp(10))
        val rb = GradientDrawable()
        rb.cornerRadius = dp(999).toFloat()
        rb.setColor(Color.parseColor("#ECEEF2"))
        retry.background = rb
        retry.setOnClickListener { startLensUpload() }
        val rlp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        rlp.topMargin = dp(14)
        errBox.addView(retry, rlp)
        body.addView(errBox, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))

        card.addView(col, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        val startW = if (root.width > 0) root.width else dm.widthPixels
        val startH = if (root.height > 0) root.height else dm.heightPixels
        val box0 = LensLayout.compute(startW, startH, dm.density)
        val clp = FrameLayout.LayoutParams(box0.width, box0.height, Gravity.TOP or Gravity.LEFT)
        clp.leftMargin = box0.left
        clp.topMargin = box0.top
        root.addView(card, clp)

        lensRoot = root
        lensCard = card
        lensLoading = loading
        lensError = errBox
        lensErrorText = errText
        layoutLensCard()
        root.addOnLayoutChangeListener { _, l, t, r, b, oldL, oldT, oldR, oldB ->
            if (r - l != oldR - oldL || b - t != oldB - oldT) layoutLensCard()
        }
    }

    /* Recompute the card box after a rotation, window resize or split-screen change. */
    private fun layoutLensCard() {
        val root = lensRoot ?: return
        val card = lensCard ?: return
        val dm = resources.displayMetrics
        val w = if (root.width > 0) root.width else dm.widthPixels
        val h = if (root.height > 0) root.height else dm.heightPixels
        val box = LensLayout.compute(w, h, dm.density)
        val lp = card.layoutParams as? FrameLayout.LayoutParams
            ?: FrameLayout.LayoutParams(box.width, box.height)
        lp.gravity = Gravity.TOP or Gravity.LEFT
        lp.width = box.width
        lp.height = box.height
        lp.leftMargin = box.left
        lp.topMargin = box.top
        card.layoutParams = lp
    }

    /* Create the Lens WebView only when the card opens for the first time. */
    @SuppressLint("SetJavaScriptEnabled")
    private fun ensureLensWeb(): WebView? {
        lensWeb?.let { return it }
        val body = lensBody ?: return null
        val lw = WebView(this)
        lw.setBackgroundColor(Color.parseColor("#1E1E21"))
        lw.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        lw.overScrollMode = View.OVER_SCROLL_NEVER
        lw.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
            setSupportZoom(true)
            mediaPlaybackRequiresUserGesture = true
            cacheMode = WebSettings.LOAD_DEFAULT
            textZoom = 100
            userAgentString = LENS_UA
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = true
        }
        try {
            val cm = CookieManager.getInstance()
            cm.setAcceptCookie(true)
            cm.setAcceptThirdPartyCookies(lw, true)
        } catch (e: Throwable) {
            // Cookie store not ready; the card still works with the upload redirect.
        }
        lw.webViewClient = object : WebViewClient() {
            override fun onPageCommitVisible(view: WebView?, url: String?) {
                if (view === lensWeb && url != null && url != "about:blank") showLensPage()
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                if (view === lensWeb && url != null && url != "about:blank") showLensPage()
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (view === lensWeb && request?.isForMainFrame == true) {
                    showLensError("Could not load Google. Check the internet and try again.")
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val u = request?.url ?: return false
                val scheme = u.scheme?.lowercase() ?: ""
                /* Keep web links inside the card; do not hand them to other apps. */
                return !(scheme == "http" || scheme == "https" || scheme == "about" || scheme == "data" || scheme == "javascript")
            }
        }
        lw.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: android.os.Message?
            ): Boolean {
                /* Pop-up links open in this same card. */
                return false
            }
        }
        body.addView(lw, 0, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        lensWeb = lw
        return lw
    }

    private fun showLensPage() {
        lensLoading?.visibility = View.GONE
        lensError?.visibility = View.GONE
        lensWeb?.visibility = View.VISIBLE
    }

    private fun showLensError(message: String) {
        lensLoading?.visibility = View.GONE
        lensWeb?.visibility = View.INVISIBLE
        lensErrorText?.text = message
        lensError?.visibility = View.VISIBLE
    }

    private fun closeLensCard() {
        lensToken++
        lensCard?.visibility = View.GONE
        lensLoading?.visibility = View.GONE
        lensError?.visibility = View.GONE
        try {
            lensWeb?.stopLoading()
            lensWeb?.loadUrl("about:blank")
            /* Drop Google page cache, history and form data. Cookies and app
               localStorage stay, so saved pages and the Lens upload still work. */
            lensWeb?.clearHistory()
            lensWeb?.clearFormData()
            lensWeb?.clearCache(true)
        } catch (e: Throwable) {
            // Nothing to clean up.
        }
    }

    /* Show the card at once, then upload the crop to Google and open the result URL here. */
    private fun openLens(dataUrl: String) {
        ui.post {
            if (dataUrl.isBlank()) return@post
            lensData = dataUrl
            val card = lensCard ?: return@post
            ensureLensWeb()
            layoutLensCard()
            card.visibility = View.VISIBLE
            card.bringToFront()
            startLensUpload()
        }
    }

    private fun startLensUpload() {
        val dataUrl = lensData
        val token = ++lensToken
        val card = lensCard ?: return
        val lw = lensWeb ?: ensureLensWeb() ?: return
        if (card.visibility != View.VISIBLE) return
        lensError?.visibility = View.GONE
        lensLoading?.visibility = View.VISIBLE
        lw.visibility = View.INVISIBLE
        lw.stopLoading()
        lw.loadUrl("about:blank")

        Thread {
            var resultUrl: String? = null
            var cookies: List<String> = emptyList()
            var err = "Google did not answer. Try again."
            try {
                val comma = dataUrl.indexOf(',')
                if (comma < 0) throw IllegalArgumentException("bad image")
                val bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
                if (bytes.isEmpty()) throw IllegalArgumentException("empty image")
                val boundary = "----TerraPage" + System.currentTimeMillis()
                val conn = URL("https://www.google.com/searchbyimage/upload")
                    .openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.instanceFollowRedirects = false
                conn.connectTimeout = 20000
                conn.readTimeout = 40000
                conn.doOutput = true
                conn.setRequestProperty("User-Agent", LENS_UA)
                conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9")
                conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary)
                conn.outputStream.use { os ->
                    val out = DataOutputStream(os)
                    fun w(s: String) { out.write(s.toByteArray(Charsets.UTF_8)) }
                    w("--$boundary\r\n")
                    w("Content-Disposition: form-data; name=\"encoded_image\"; filename=\"image.jpg\"\r\n")
                    w("Content-Type: image/jpeg\r\n\r\n")
                    out.write(bytes)
                    w("\r\n--$boundary\r\n")
                    w("Content-Disposition: form-data; name=\"image_content\"\r\n\r\n")
                    w("\r\n--$boundary--\r\n")
                    out.flush()
                }
                val code = conn.responseCode
                val loc = conn.getHeaderField("Location")
                val found = ArrayList<String>()
                for ((k, v) in conn.headerFields) {
                    if (k != null && k.equals("Set-Cookie", true) && v != null) found.addAll(v)
                }
                conn.disconnect()
                if (code in 300..399 && !loc.isNullOrBlank()) {
                    resultUrl = URL(URL("https://www.google.com/searchbyimage/upload"), loc).toString()
                    cookies = found
                } else if (code == 429) {
                    err = "Google is busy. Wait a moment and try again."
                } else if (code == 413) {
                    err = "The picture is too large. Select a smaller part."
                }
            } catch (e: Throwable) {
                err = "No internet or Google took too long. Try again."
            }
            val url = resultUrl
            val ck = cookies
            val message = err
            ui.post {
                if (token != lensToken || lensCard?.visibility != View.VISIBLE) return@post
                if (url != null) {
                    try {
                        val cm = CookieManager.getInstance()
                        for (c in ck) {
                            cm.setCookie("https://www.google.com", c)
                            cm.setCookie("https://www.google.co.uk", c)
                        }
                        cm.flush()
                    } catch (e: Throwable) {
                        // No cookies kept; the result page may still load.
                    }
                    lw.visibility = View.VISIBLE
                    lw.loadUrl(url)
                    ui.postDelayed({
                        if (token == lensToken && lensLoading?.visibility == View.VISIBLE) {
                            showLensError("Google took too long. Try again.")
                        }
                    }, 45000)
                } else {
                    showLensError(message)
                }
            }
        }.start()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideBars()
    }

    private fun callPage(fn: String) {
        try {
            web.evaluateJavascript(
                "(function(){try{return window.$fn?window.$fn():false}catch(e){return false}})()",
                null
            )
        } catch (e: Throwable) {
            // WebView not ready yet.
        }
    }

    override fun onPause() {
        super.onPause()
        /* Stop half-done touch input when the app goes to the background. */
        if (::inkView.isInitialized) inkView.cancelActiveInput()
        callPage("__tpPause")
    }

    override fun onResume() {
        super.onResume()
        hideBars()
        /* Clear stale pointers and refit the canvas bounds after a quick return. */
        callPage("__tpResume")
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        layoutLensCard()
        ui.post { layoutLensCard() }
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
                if (lensCard?.visibility == View.VISIBLE) closeLensCard()
                else finish()
            }
        }
    }

    inner class Bridge {
        @JavascriptInterface
        fun hasNativeInk(): Boolean = true

        @JavascriptInterface
        fun inkSetUiRects(json: String) {
            val d = resources.displayMetrics.density
            val parsed = runCatching {
                val arr = JSONArray(json)
                val out = ArrayList<RectF>(arr.length())
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val l = (o.optDouble("l", 0.0).toFloat()) * d
                    val t = (o.optDouble("t", 0.0).toFloat()) * d
                    val r = (o.optDouble("r", 0.0).toFloat()) * d
                    val b = (o.optDouble("b", 0.0).toFloat()) * d
                    if (r > l && b > t) out.add(RectF(l, t, r, b))
                }
                out
            }.getOrElse { emptyList() }
            uiRects = parsed
        }

        @JavascriptInterface
        fun inkSetTool(tool: String) {
            ui.post { inkView.setTool(tool) }
        }

        @JavascriptInterface
        fun inkSetPen(color: String, width: Float, alpha: Float, pressure: Boolean) {
            ui.post { inkView.setPen(color, width, alpha, pressure) }
        }

        @JavascriptInterface
        fun inkSetMark(color: String, width: Float, alpha: Float) {
            ui.post { inkView.setMark(color, width, alpha) }
        }

        @JavascriptInterface
        fun inkSetErase(mode: String, width: Float, scribble: Boolean, sensitivity: Float) {
            ui.post { inkView.setErase(mode, width, scribble, sensitivity) }
        }

        @JavascriptInterface
        fun inkUndo() {
            ui.post { inkView.undo() }
        }

        @JavascriptInterface
        fun inkRedo() {
            ui.post { inkView.redo() }
        }

        @JavascriptInterface
        fun inkClear(): Boolean {
            var cleared = false
            val latch = java.util.concurrent.CountDownLatch(1)
            ui.post {
                cleared = inkView.clearCanvas()
                latch.countDown()
            }
            runCatching { latch.await(1, java.util.concurrent.TimeUnit.SECONDS) }
            return cleared
        }

        @JavascriptInterface
        fun inkZoomBy(factor: Float) {
            ui.post { inkView.zoomBy(factor) }
        }

        @JavascriptInterface
        fun inkResetZoom() {
            ui.post { inkView.resetZoom() }
        }

        @JavascriptInterface
        fun inkSetZoomLock(locked: Boolean) {
            ui.post { inkView.setZoomLock(locked) }
        }

        @JavascriptInterface
        fun inkAddText(text: String, color: String) {
            ui.post { inkView.addText(text, color) }
        }

        @JavascriptInterface
        fun inkDeleteSel() {
            ui.post { inkView.deleteSelection() }
        }

        @JavascriptInterface
        fun inkDuplicateSel() {
            ui.post { inkView.duplicateSelection() }
        }

        @JavascriptInterface
        fun inkAskSelectionAI() {
            ui.post {
                val url = inkView.selectionJpegDataUrl()
                if (url.isNotEmpty()) openLens(url)
            }
        }

        @JavascriptInterface
        fun inkExportPng(name: String) {
            ui.post {
                val bytes = inkView.renderViewportPngBytes()
                if (bytes != null) {
                    savePngBytesAsync(bytes, name)
                } else {
                    web.evaluateJavascript("window.exportDone&&exportDone(\"Could not save\")", null)
                }
            }
        }

        @JavascriptInterface
        fun inkImportLegacy(json: String) {
            ui.post { inkView.importLegacyItems(json) }
        }

        @JavascriptInterface
        fun inkHasSavedCanvas(): Boolean = inkView.hasSavedCanvas()

        @JavascriptInterface
        fun inkGetState(): String = inkView.getStateJson()

        @JavascriptInterface
        fun savePng(dataUrl: String, name: String) {
            savePngAsync(dataUrl, name)
        }

        @JavascriptInterface
        fun exitApp() {
            ui.post { finish() }
        }

        /* Lasso "Ask AI": send the selected crop to Google Lens in the side card. */
        @JavascriptInterface
        fun lensSearch(dataUrl: String) {
            openLens(dataUrl)
        }

        /* The user enters their own key in the AI Chat card. It is stored in private
           app storage and only read here on the device. It is never logged or sent to JS. */
        @JavascriptInterface
        fun hasApiKey(): Boolean = prefs().getString(API_KEY, "")?.isNotBlank() == true

        @JavascriptInterface
        fun saveApiKey(key: String): Boolean {
            val k = key.trim()
            if (k.isEmpty() || k.length > 512) return false
            for (c in k) if (c.isWhitespace() || c.isISOControl()) return false
            return prefs().edit().putString(API_KEY, k).commit()
        }

        @JavascriptInterface
        fun clearApiKey(): Boolean = prefs().edit().remove(API_KEY).commit()

        /* The page runs from file://, so a plain fetch can be blocked. This bridge posts
           the request on a background thread and hands the answer back to the page. */
        @JavascriptInterface
        fun aiChat(payload: String, id: String) {
            val key = prefs().getString(API_KEY, "").orEmpty()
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
        val comma = dataUrl.indexOf(',')
        if (comma < 0) {
            ui.post { web.evaluateJavascript("window.exportDone&&exportDone(\"Could not save\")", null) }
            return
        }
        val bytes = runCatching { Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT) }.getOrNull()
        if (bytes == null) {
            ui.post { web.evaluateJavascript("window.exportDone&&exportDone(\"Could not save\")", null) }
            return
        }
        savePngBytesAsync(bytes, name)
    }

    private fun savePngBytesAsync(bytes: ByteArray, name: String) {
        Thread {
            var message = "Saved to Pictures"
            var pendingUri: Uri? = null
            var outFile: File? = null
            try {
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
                    pendingUri = uri
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                        ?: throw IllegalStateException("no stream")
                    values.clear()
                    values.put(MediaStore.Images.Media.IS_PENDING, 0)
                    if (contentResolver.update(uri, values, null, null) <= 0) {
                        throw IllegalStateException("publish failed")
                    }
                    pendingUri = null
                } else {
                    val dir = File(getExternalFilesDir(null), "exports")
                    if (!dir.exists()) dir.mkdirs()
                    val file = File(dir, safe)
                    outFile = file
                    FileOutputStream(file).use { it.write(bytes) }
                    message = "Opening share sheet"
                    ui.post { sharePng(file) }
                }
            } catch (e: Throwable) {
                pendingUri?.let { runCatching { contentResolver.delete(it, null, null) } }
                outFile?.let { runCatching { it.delete() } }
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
