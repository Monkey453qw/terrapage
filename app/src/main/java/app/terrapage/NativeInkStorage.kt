package app.terrapage

import android.content.Context
import android.graphics.Color
import android.graphics.RectF
import androidx.ink.strokes.MutableStrokeInputBatch
import androidx.ink.strokes.Stroke
import androidx.ink.strokes.StrokeInput
import androidx.ink.brush.InputToolType
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.abs

/** Raw pointer sample stored alongside every stroke for persistence, erasing, and export. */
data class InkSample(
    val x: Float,
    val y: Float,
    val tMillis: Long,
    val pressure: Float = 0.5f,
    val isStylus: Boolean = true,
)

/** One canvas item: either a Jetpack Ink stroke ("pen" / "mark") or a text label ("text"). */
sealed class InkItem {
    abstract val id: String
    abstract fun bounds(): RectF
    abstract fun translated(dx: Float, dy: Float): InkItem
    abstract fun toJson(): JSONObject

    data class StrokeItem(
        override val id: String,
        val kind: String, // "pen" or "mark"
        val colorHex: String,
        val width: Float,
        val alpha: Float,
        val samples: List<InkSample>,
        val pressureEnabled: Boolean = true,
    ) : InkItem() {

        @Volatile
        private var cachedStroke: Stroke? = null

        @Volatile
        private var cachedBounds: RectF? = null

        fun stroke(): Stroke? {
            cachedStroke?.let { return it }
            if (samples.isEmpty()) return null
            val built = buildStroke(this)
            cachedStroke = built
            return built
        }

        override fun bounds(): RectF {
            cachedBounds?.let { return RectF(it) }
            val pad = (width * 0.8f).coerceAtLeast(1f)
            if (samples.isEmpty()) return RectF()
            var x0 = Float.POSITIVE_INFINITY
            var y0 = Float.POSITIVE_INFINITY
            var x1 = Float.NEGATIVE_INFINITY
            var y1 = Float.NEGATIVE_INFINITY
            for (s in samples) {
                if (s.x < x0) x0 = s.x
                if (s.y < y0) y0 = s.y
                if (s.x > x1) x1 = s.x
                if (s.y > y1) y1 = s.y
            }
            val r = RectF(x0 - pad, y0 - pad, x1 + pad, y1 + pad)
            cachedBounds = r
            return RectF(r)
        }

        override fun translated(dx: Float, dy: Float): InkItem = copy(
            samples = samples.map { it.copy(x = it.x + dx, y = it.y + dy) },
        )

        override fun toJson(): JSONObject {
            val pts = JSONArray()
            for (s in samples) {
                pts.put(s.x.toDouble())
                pts.put(s.y.toDouble())
                pts.put(s.tMillis)
                pts.put(s.pressure.toDouble())
                pts.put(if (s.isStylus) 1 else 0)
            }
            return JSONObject()
                .put("t", "s")
                .put("id", id)
                .put("k", kind)
                .put("c", colorHex)
                .put("w", width.toDouble())
                .put("a", alpha.toDouble())
                .put("pr", pressureEnabled)
                .put("p", pts)
        }
    }

    data class TextItem(
        override val id: String,
        val text: String,
        val x: Float,
        val y: Float,
        val colorHex: String,
    ) : InkItem() {
        override fun bounds(): RectF {
            val approxW = (text.length * 14.5f).coerceAtLeast(24f)
            return RectF(x, y - 26f, x + approxW, y + 7f)
        }

        override fun translated(dx: Float, dy: Float): InkItem = copy(x = x + dx, y = y + dy)

        override fun toJson(): JSONObject = JSONObject()
            .put("t", "x")
            .put("id", id)
            .put("s", text)
            .put("x", x.toDouble())
            .put("y", y.toDouble())
            .put("c", colorHex)
    }

    companion object {
        fun buildStroke(item: StrokeItem): Stroke? {
            if (item.samples.isEmpty()) return null
            return runCatching {
                val brush = NativeInkBrushes.build(
                    kind = item.kind,
                    colorHex = item.colorHex,
                    width = item.width,
                    alpha = item.alpha,
                    pressureEnabled = item.pressureEnabled,
                )
                val batch = MutableStrokeInputBatch()
                val t0 = item.samples.first().tMillis
                var prevT = -1L
                for (s in item.samples) {
                    var elapsed = (s.tMillis - t0).coerceAtLeast(0L)
                    if (elapsed <= prevT) elapsed = prevT + 1L
                    prevT = elapsed
                    val toolType = if (s.isStylus) InputToolType.STYLUS else InputToolType.TOUCH
                    val input = if (s.isStylus) {
                        StrokeInput.create(
                            x = s.x,
                            y = s.y,
                            elapsedTimeMillis = elapsed,
                            toolType = toolType,
                            pressure = s.pressure.coerceIn(0f, 1f),
                        )
                    } else {
                        StrokeInput.create(
                            x = s.x,
                            y = s.y,
                            elapsedTimeMillis = elapsed,
                            toolType = toolType,
                        )
                    }
                    batch.add(input)
                }
                Stroke(brush = brush, inputs = batch)
            }.getOrNull()
        }

        fun fromJson(o: JSONObject): InkItem? {
            val type = o.optString("t")
            val id = o.optString("id").ifBlank { newId() }
            return when (type) {
                "x" -> {
                    val text = o.optString("s")
                    if (text.isEmpty()) return null
                    TextItem(
                        id = id,
                        text = text,
                        x = o.optDouble("x", 0.0).toFloat(),
                        y = o.optDouble("y", 0.0).toFloat(),
                        colorHex = o.optString("c", "#f5f5f7").ifBlank { "#f5f5f7" },
                    )
                }
                "s" -> {
                    val arr = o.optJSONArray("p") ?: return null
                    val stride = if (arr.length() % 5 == 0) 5 else 2
                    val samples = ArrayList<InkSample>(arr.length() / stride)
                    var i = 0
                    var idx = 0L
                    while (i + stride - 1 < arr.length()) {
                        val x = arr.optDouble(i, Double.NaN).toFloat()
                        val y = arr.optDouble(i + 1, Double.NaN).toFloat()
                        if (x.isFinite() && y.isFinite()) {
                            if (stride == 5) {
                                val t = arr.optLong(i + 2, idx * 8L)
                                val p = arr.optDouble(i + 3, 0.5).toFloat()
                                val st = arr.optInt(i + 4, 1) == 1
                                samples.add(InkSample(x, y, t, p, st))
                            } else {
                                samples.add(InkSample(x, y, idx * 8L, 0.5f, false))
                            }
                            idx++
                        }
                        i += stride
                    }
                    if (samples.isEmpty()) return null
                    val color = o.optString("c", "#f5f5f7").ifBlank { "#f5f5f7" }
                    val alpha = o.optDouble("a", 1.0).toFloat().coerceIn(0.05f, 1f)
                    val width = o.optDouble("w", 4.0).toFloat().coerceIn(0.5f, 80f)
                    val kind = o.optString("k").ifBlank { if (alpha < 0.7f && width >= 6f) "mark" else "pen" }
                    val pr = o.optBoolean("pr", true)
                    StrokeItem(id, kind, color, width, alpha, samples, pr)
                }
                else -> null
            }
        }

        private var seq = 0L
        fun newId(): String = "${System.currentTimeMillis()}-${++seq}"
    }
}

/** Saved camera state for the single scratchpad canvas. */
data class InkViewState(
    val x: Float = 0f,
    val y: Float = 0f,
    val zoom: Float = 1f,
    val lock: Boolean = false,
)

/**
 * Atomic JSON storage for the single scratchpad canvas at `files/terrapage_canvas.json`.
 * Keeps writes off the UI thread and never corrupts the saved file on crash.
 */
class NativeInkStorage(context: Context) {
    private val file = File(context.filesDir, "terrapage_canvas.json")
    private val viewFile = File(context.filesDir, "terrapage_view.json")
    private val io = Executors.newSingleThreadExecutor()

    fun loadItems(): List<InkItem> = runCatching {
        if (!file.exists()) return emptyList()
        val root = JSONObject(file.readText())
        val arr = root.optJSONArray("items") ?: return emptyList()
        val out = ArrayList<InkItem>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            InkItem.fromJson(o)?.let(out::add)
        }
        out
    }.getOrElse { emptyList() }

    fun saveItemsAsync(items: List<InkItem>) {
        val snapshot = items.toList()
        io.execute {
            runCatching {
                val arr = JSONArray()
                for (it in snapshot) arr.put(it.toJson())
                val root = JSONObject().put("v", 1).put("items", arr)
                writeAtomic(file, root.toString())
            }
        }
    }

    fun loadView(): InkViewState = runCatching {
        if (!viewFile.exists()) return InkViewState()
        val o = JSONObject(viewFile.readText())
        val x = o.optDouble("x", 0.0).toFloat()
        val y = o.optDouble("y", 0.0).toFloat()
        val z = o.optDouble("z", 1.0).toFloat().coerceIn(0.15f, 6f)
        val lock = o.optBoolean("lock", false)
        InkViewState(
            x = if (x.isFinite()) x else 0f,
            y = if (y.isFinite()) y else 0f,
            zoom = if (z.isFinite()) z else 1f,
            lock = lock,
        )
    }.getOrElse { InkViewState() }

    fun saveViewAsync(state: InkViewState) {
        io.execute {
            runCatching {
                val o = JSONObject()
                    .put("x", state.x.toDouble())
                    .put("y", state.y.toDouble())
                    .put("z", state.zoom.toDouble())
                    .put("lock", state.lock)
                writeAtomic(viewFile, o.toString())
            }
        }
    }

    fun hasSavedCanvas(): Boolean = file.exists() && file.length() > 0L

    /** Imports legacy WebView `localStorage` items array on first upgrade. */
    fun parseLegacyItems(json: String): List<InkItem> = runCatching {
        val arr = JSONArray(json)
        val out = ArrayList<InkItem>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            InkItem.fromJson(o)?.let(out::add)
        }
        out
    }.getOrElse { emptyList() }

    private fun writeAtomic(target: File, text: String) {
        target.parentFile?.mkdirs()
        val tmp = File(target.path + ".tmp")
        tmp.writeText(text, Charsets.UTF_8)
        if (!tmp.renameTo(target)) {
            target.delete()
            tmp.renameTo(target)
        }
    }
}

/** Distance from point (px, py) to segment (ax, ay)-(bx, by). */
fun pointToSegmentDistance(
    px: Float,
    py: Float,
    ax: Float,
    ay: Float,
    bx: Float,
    by: Float,
): Float {
    val dx = bx - ax
    val dy = by - ay
    val lenSq = dx * dx + dy * dy
    val t = if (lenSq > 0f) (((px - ax) * dx + (py - ay) * dy) / lenSq).coerceIn(0f, 1f) else 0f
    val cx = ax + t * dx
    val cy = ay + t * dy
    val ex = px - cx
    val ey = py - cy
    return kotlin.math.sqrt(ex * ex + ey * ey)
}

/** Point-in-polygon ray cast for lasso selection and lasso erase. */
fun pointInPolygon(x: Float, y: Float, poly: List<Pair<Float, Float>>): Boolean {
    if (poly.size < 3) return false
    var inside = false
    var j = poly.lastIndex
    for (i in poly.indices) {
        val (xi, yi) = poly[i]
        val (xj, yj) = poly[j]
        val intersect = ((yi > y) != (yj > y)) &&
            (x < (xj - xi) * (y - yi) / (if (abs(yj - yi) < 1e-6f) 1e-6f else (yj - yi)) + xi)
        if (intersect) inside = !inside
        j = i
    }
    return inside
}
