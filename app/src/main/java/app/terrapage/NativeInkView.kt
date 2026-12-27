package app.terrapage

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import androidx.ink.authoring.InProgressStrokeId
import androidx.ink.authoring.InProgressStrokesFinishedListener
import androidx.ink.authoring.InProgressStrokesView
import androidx.ink.rendering.android.canvas.CanvasStrokeRenderer
import androidx.ink.strokes.Stroke
import androidx.input.motionprediction.MotionEventPredictor
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Low-latency, front-buffered native ink canvas powered by Jetpack Ink 1.0.0
 * and MotionEventPredictor. Sits behind TerraPage's transparent WebView UI so
 * all dock, popover, calculator, OMR, AI chat, and Lens chrome remain untouched.
 */
@SuppressLint("ViewConstructor")
class NativeInkView(
    context: Context,
    private val storage: NativeInkStorage,
    private val onStateChanged: (JSONObject) -> Unit,
    private val onDrawingActive: (Boolean) -> Unit,
) : FrameLayout(context), InProgressStrokesFinishedListener {

    private val ui = Handler(Looper.getMainLooper())
    private val renderer = CanvasStrokeRenderer.create()
    private val committedView = CommittedInkView(context)
    private val inProgressView = InProgressStrokesView(context)
    private val predictor: MotionEventPredictor

    private var items: MutableList<InkItem> = storage.loadItems().toMutableList()
    private val history = ArrayDeque<List<InkItem>>()
    private val future = ArrayDeque<List<InkItem>>()

    // Camera state (world -> screen: sx = wx * zoom + panX)
    private var viewState = storage.loadView()
    private var penSeen = false

    // Edge bands owned by Android's system bars / gesture navigation.
    private var gestureLeft = 0
    private var gestureTop = 0
    private var gestureRight = 0
    private var gestureBottom = 0
    private var ignoringSystemGesture = false
    private var strokeNearGestureEdge = false

    // Tool settings synced from TerraPage's existing JS popovers
    private var tool = "pen" // "pen" | "mark" | "erase" | "sel"
    private var penColor = "#f5f5f7"
    private var penWidth = 4f
    private var penAlpha = 1f
    private var penPressure = true
    private var markColor = "#ffd60a"
    private var markWidth = 16f
    private var markAlpha = 0.4f
    private var eraseMode = "pixel" // "pixel" | "stroke" | "lasso"
    private var eraseWidth = 20f
    private var scribbleEnabled = false
    private var scribbleSens = 1.5f

    // In-flight stroke bookkeeping (wet -> dry handoff)
    private data class PendingStroke(
        val kind: String,
        val colorHex: String,
        val width: Float,
        val alpha: Float,
        val pressureEnabled: Boolean,
        val samples: MutableList<InkSample>,
    )

    private var activeStrokeId: InProgressStrokeId? = null
    private var activePointerId: Int = MotionEvent.INVALID_POINTER_ID
    private val pendingById = HashMap<InProgressStrokeId, PendingStroke>()
    private val liveStrokes = LinkedHashMap<InProgressStrokeId, Stroke>()

    // Selection & gesture state
    private var selectedIds = LinkedHashSet<String>()
    private var selectionBounds: RectF? = null
    private var draggingSelection = false
    private var dragStartWorld = 0f to 0f
    private var dragDelta = 0f to 0f
    private var lassoPoints = ArrayList<Pair<Float, Float>>()
    private var lassoMode = "sel" // "sel" | "erase"
    private var erasingSnapshot: List<InkItem>? = null
    private var panning = false
    private var panStart = 0f to 0f
    private var panOrigin = 0f to 0f

    // Two-finger pinch/pan state
    private var pinching = false
    private var pinchDist0 = 1f
    private var pinchZoom0 = 1f
    private var pinchPan0 = 0f to 0f
    private var pinchMid0 = 0f to 0f
    private var pinchMidPrev = 0f to 0f

    private var textOffsetIndex = 0
    private var viewSaveScheduled = false

    private val scratchWorldToScreen = Matrix()
    private val scratchScreenToWorld = Matrix()
    private val scratchIdentity = Matrix()

    init {
        setBackgroundColor(Color.BLACK)
        addView(committedView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        addView(inProgressView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        inProgressView.addFinishedStrokesListener(this)
        inProgressView.eagerInit()
        predictor = MotionEventPredictor.newInstance(inProgressView)
        updateTransforms()
        post { emitState() }
    }

    // ---- Public API called from MainActivity bridge ----

    fun hasSavedCanvas(): Boolean = storage.hasSavedCanvas()

    /**
     * Reserves the screen edges used to reveal the system bars and to perform
     * gesture-navigation swipes (home, back, recents). Touches starting there
     * are handed to Android instead of starting an ink stroke.
     */
    fun setGestureBands(left: Int, top: Int, right: Int, bottom: Int) {
        val d = resources.displayMetrics.density
        val side = if (gestureNavigation()) (26f * d).roundToInt() else 0
        gestureLeft = maxOf(left, side)
        gestureRight = maxOf(right, side)
        gestureTop = maxOf(top, (34f * d).roundToInt())
        gestureBottom = maxOf(bottom, (48f * d).roundToInt())
    }

    private fun gestureNavigation(): Boolean {
        val id = resources.getIdentifier("config_navBarInteractionMode", "integer", "android")
        return id != 0 && resources.getInteger(id) == 2
    }

    private fun inGestureBand(sx: Float, sy: Float, margin: Float = 0f): Boolean {
        val w = width
        val h = height
        return w <= 0 || h <= 0 ||
            sx <= gestureLeft + margin || sx >= w - gestureRight - margin ||
            sy <= gestureTop + margin || sy >= h - gestureBottom - margin
    }

    fun importLegacyItems(json: String) {
        if (items.isNotEmpty()) return
        val imported = storage.parseLegacyItems(json)
        if (imported.isEmpty()) return
        items = imported.toMutableList()
        storage.saveItemsAsync(items)
        committedView.invalidate()
        emitState()
    }

    fun setTool(nextTool: String) {
        cancelActiveInput()
        tool = when (nextTool) {
            "pen", "mark", "erase", "sel" -> nextTool
            else -> "pen"
        }
        if (selectedIds.isNotEmpty() && tool != "sel") {
            clearSelection()
        }
        emitState()
    }

    fun setPen(color: String, width: Float, alpha: Float, pressure: Boolean) {
        penColor = color.ifBlank { "#f5f5f7" }
        penWidth = width.coerceIn(0.5f, 40f)
        penAlpha = alpha.coerceIn(0.05f, 1f)
        penPressure = pressure
    }

    fun setMark(color: String, width: Float, alpha: Float) {
        markColor = color.ifBlank { "#ffd60a" }
        markWidth = width.coerceIn(2f, 80f)
        markAlpha = alpha.coerceIn(0.05f, 1f)
    }

    fun setErase(mode: String, width: Float, scribble: Boolean, sensitivity: Float) {
        eraseMode = when (mode) {
            "pixel", "stroke", "lasso" -> mode
            else -> "pixel"
        }
        eraseWidth = width.coerceIn(4f, 100f)
        scribbleEnabled = scribble
        scribbleSens = sensitivity.coerceIn(0.5f, 4f)
    }

    fun undo() {
        cancelActiveInput()
        if (history.isEmpty()) return
        future.addLast(items.toList())
        if (future.size > MAX_HISTORY) future.removeFirst()
        items = history.removeLast().toMutableList()
        clearSelection()
        storage.saveItemsAsync(items)
        committedView.invalidate()
        emitState()
    }

    fun redo() {
        cancelActiveInput()
        if (future.isEmpty()) return
        history.addLast(items.toList())
        if (history.size > MAX_HISTORY) history.removeFirst()
        items = future.removeLast().toMutableList()
        clearSelection()
        storage.saveItemsAsync(items)
        committedView.invalidate()
        emitState()
    }

    fun clearCanvas(): Boolean {
        cancelActiveInput()
        if (items.isEmpty()) return false
        commit(emptyList())
        clearSelection()
        return true
    }

    fun zoomBy(factor: Float) {
        if (viewState.lock) return
        val cx = width / 2f
        val cy = height / 2f
        val nextZ = (viewState.zoom * factor).coerceIn(MIN_ZOOM, MAX_ZOOM)
        val ratio = nextZ / viewState.zoom
        viewState = viewState.copy(
            x = cx - (cx - viewState.x) * ratio,
            y = cy - (cy - viewState.y) * ratio,
            zoom = nextZ,
        )
        onViewChanged()
    }

    fun resetZoom() {
        if (viewState.lock) return
        val cx = width / 2f
        val cy = height / 2f
        val ratio = 1f / viewState.zoom
        var nx = cx - (cx - viewState.x) * ratio
        var ny = cy - (cy - viewState.y) * ratio
        viewState = viewState.copy(x = nx, y = ny, zoom = 1f)
        if (items.isNotEmpty() && !anyItemVisible()) {
            val all = computeBounds(items)
            if (all != null) {
                nx = width / 2f - all.centerX() * viewState.zoom
                ny = height / 2f - all.centerY() * viewState.zoom
                viewState = viewState.copy(x = nx, y = ny)
            }
        }
        onViewChanged()
    }

    fun setZoomLock(locked: Boolean) {
        viewState = viewState.copy(lock = locked)
        scheduleSaveView()
        emitState()
    }

    fun addText(text: String, colorHex: String = "#f5f5f7") {
        val clean = text.trim()
        if (clean.isEmpty()) return
        val w = width.coerceAtLeast(1).toFloat()
        val h = height.coerceAtLeast(1).toFloat()
        val sx = w * 0.18f
        val sy = h * 0.30f + (textOffsetIndex++ % 6) * 38f
        val wx = (sx - viewState.x) / viewState.zoom
        val wy = (sy - viewState.y) / viewState.zoom
        commit(items + InkItem.TextItem(InkItem.newId(), clean, wx, wy, colorHex))
    }

    fun deleteSelection() {
        if (selectedIds.isEmpty()) return
        commit(items.filterNot { it.id in selectedIds })
        clearSelection()
    }

    fun duplicateSelection() {
        if (selectedIds.isEmpty()) return
        val added = ArrayList<InkItem>()
        val newSel = LinkedHashSet<String>()
        for (it in items) {
            if (it.id in selectedIds) {
                val copy = when (val moved = it.translated(28f, 28f)) {
                    is InkItem.StrokeItem -> moved.copy(id = InkItem.newId())
                    is InkItem.TextItem -> moved.copy(id = InkItem.newId())
                }
                added.add(copy)
                newSel.add(copy.id)
            }
        }
        if (added.isNotEmpty()) {
            selectedIds = newSel
            commit(items + added)
            recomputeSelectionBounds()
            emitState()
        }
    }

    /** Renders only the selected items on pure black JPEG for Google Lens search. */
    fun selectionJpegDataUrl(): String {
        val chosen = items.filter { it.id in selectedIds }
        val b = computeBounds(chosen) ?: return ""
        val pad = 32f
        val w = b.width() + 2f * pad
        val h = b.height() + 2f * pad
        if (w <= 0f || h <= 0f) return ""
        val longest = max(w, h)
        val scale = min(1024f / longest, max(1f, 768f / longest))
        val bw = max(1, ceil(w * scale).toInt())
        val bh = max(1, ceil(h * scale).toInt())
        val bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.BLACK)
        val m = Matrix()
        m.setTranslate(-(b.left - pad), -(b.top - pad))
        m.postScale(scale, scale)
        drawItems(canvas, chosen, m)
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 92, out)
        bmp.recycle()
        return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    /** Renders the current viewport at 2x scale onto a PNG Bitmap for saving. */
    fun renderViewportPngBytes(): ByteArray? {
        val vw = width
        val vh = height
        if (vw <= 0 || vh <= 0) return null
        val scale = 2f
        val bw = max(1, (vw * scale).roundToInt())
        val bh = max(1, (vh * scale).roundToInt())
        val bmp = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.BLACK)
        val m = Matrix(scratchWorldToScreen)
        m.postScale(scale, scale)
        drawItems(canvas, items, m)
        val out = ByteArrayOutputStream()
        val ok = bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
        bmp.recycle()
        return if (ok) out.toByteArray() else null
    }

    fun getStateJson(): String = buildStateJson().toString()

    fun cancelActiveInput() {
        val sid = activeStrokeId
        if (sid != null) {
            runCatching { inProgressView.cancelUnfinishedStrokes() }
            pendingById.remove(sid)
            activeStrokeId = null
            activePointerId = MotionEvent.INVALID_POINTER_ID
        }
        erasingSnapshot?.let { snap ->
            items = snap.toMutableList()
            erasingSnapshot = null
            committedView.invalidate()
        }
        pinching = false
        panning = false
        draggingSelection = false
        strokeNearGestureEdge = false
        dragDelta = 0f to 0f
        if (lassoPoints.isNotEmpty()) {
            lassoPoints.clear()
            committedView.invalidate()
        }
        onDrawingActive(false)
    }

    // ---- Touch handling: pure native MotionEvent -> Jetpack Ink ----

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        val action = event.actionMasked
        val pointerIndex = event.actionIndex
        val pointerId = event.getPointerId(pointerIndex)
        val toolType = event.getToolType(pointerIndex)
        val isStylus = toolType == MotionEvent.TOOL_TYPE_STYLUS || toolType == MotionEvent.TOOL_TYPE_ERASER

        if (action == MotionEvent.ACTION_DOWN) {
            if (inGestureBand(event.x, event.y)) {
                ignoringSystemGesture = true
                cancelActiveInput()
                return false
            }
            ignoringSystemGesture = false
        } else if (ignoringSystemGesture) {
            if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                ignoringSystemGesture = false
            }
            return true
        }

        if (isStylus) penSeen = true

        when (action) {
            MotionEvent.ACTION_DOWN -> {
                onDrawingActive(true)
                if (toolType == MotionEvent.TOOL_TYPE_FINGER && penSeen) {
                    panning = true
                    panStart = event.x to event.y
                    panOrigin = viewState.x to viewState.y
                    return true
                }
                startPrimaryAction(event, pointerId, pointerIndex, isStylus, toolType == MotionEvent.TOOL_TYPE_ERASER)
                return true
            }

            MotionEvent.ACTION_POINTER_DOWN -> {
                if (inGestureBand(event.getX(pointerIndex), event.getY(pointerIndex))) {
                    ignoringSystemGesture = true
                    cancelPrimaryForPinch()
                    onDrawingActive(false)
                    return true
                }
                if (event.pointerCount == 2 &&
                    event.getToolType(0) == MotionEvent.TOOL_TYPE_FINGER &&
                    event.getToolType(1) == MotionEvent.TOOL_TYPE_FINGER
                ) {
                    cancelPrimaryForPinch()
                    pinching = true
                    val x0 = event.getX(0)
                    val y0 = event.getY(0)
                    val x1 = event.getX(1)
                    val y1 = event.getY(1)
                    pinchDist0 = max(1f, hypot(x1 - x0, y1 - y0))
                    pinchZoom0 = viewState.zoom
                    pinchPan0 = viewState.x to viewState.y
                    pinchMid0 = ((x0 + x1) * 0.5f) to ((y0 + y1) * 0.5f)
                    pinchMidPrev = pinchMid0
                }
                return true
            }

            MotionEvent.ACTION_MOVE -> {
                if (pinching && event.pointerCount >= 2) {
                    handlePinchMove(event)
                    return true
                }
                if (panning) {
                    viewState = viewState.copy(
                        x = panOrigin.first + (event.x - panStart.first),
                        y = panOrigin.second + (event.y - panStart.second),
                    )
                    onViewChanged()
                    return true
                }
                if (draggingSelection) {
                    val (wx, wy) = screenToWorld(event.x, event.y)
                    dragDelta = (wx - dragStartWorld.first) to (wy - dragStartWorld.second)
                    committedView.invalidate()
                    return true
                }
                if (lassoPoints.isNotEmpty()) {
                    lassoPoints.add(screenToWorld(event.x, event.y))
                    committedView.invalidate()
                    return true
                }
                if (erasingSnapshot != null) {
                    val idx = event.findPointerIndex(activePointerId)
                    if (idx >= 0) {
                        for (h in 0 until event.historySize) {
                            val (wx, wy) = screenToWorld(event.getHistoricalX(idx, h), event.getHistoricalY(idx, h))
                            eraseAt(wx, wy)
                        }
                        val (wx, wy) = screenToWorld(event.getX(idx), event.getY(idx))
                        eraseAt(wx, wy)
                    }
                    return true
                }
                val sid = activeStrokeId
                if (sid != null && activePointerId != MotionEvent.INVALID_POINTER_ID) {
                    val idx = event.findPointerIndex(activePointerId)
                    /* A quick edge-cutting flick from just outside the band is a system gesture, not ink. */
                    if (idx >= 0 && strokeNearGestureEdge &&
                        inGestureBand(event.getX(idx), event.getY(idx)) &&
                        (pendingById[sid]?.samples?.size ?: 99) < 16
                    ) {
                        ignoringSystemGesture = true
                        cancelActiveInput()
                        return true
                    }
                    predictor.record(event)
                    val predicted = predictor.predict()
                    if (idx >= 0) {
                        val pending = pendingById[sid]
                        if (pending != null) {
                            val st = event.getToolType(idx) == MotionEvent.TOOL_TYPE_STYLUS
                            for (h in 0 until event.historySize) {
                                val (wx, wy) = screenToWorld(event.getHistoricalX(idx, h), event.getHistoricalY(idx, h))
                                pending.samples.add(
                                    InkSample(wx, wy, event.getHistoricalEventTime(h), event.getHistoricalPressure(idx, h), st),
                                )
                            }
                            val (wx, wy) = screenToWorld(event.getX(idx), event.getY(idx))
                            pending.samples.add(InkSample(wx, wy, event.eventTime, event.getPressure(idx), st))
                        }
                        runCatching {
                            inProgressView.addToStroke(event, activePointerId, sid, predicted)
                        }
                    }
                    predicted?.recycle()
                }
                return true
            }

            MotionEvent.ACTION_POINTER_UP -> {
                if (pinching && event.pointerCount <= 2) {
                    pinching = false
                    scheduleSaveView()
                    emitState()
                }
                return true
            }

            MotionEvent.ACTION_UP -> {
                finishGesture(event)
                return true
            }

            MotionEvent.ACTION_CANCEL -> {
                cancelActiveInput()
                return true
            }
        }
        return super.onTouchEvent(event)
    }

    private fun startPrimaryAction(
        event: MotionEvent,
        pointerId: Int,
        pointerIndex: Int,
        isStylus: Boolean,
        isHardwareEraser: Boolean,
    ) {
        val sx = event.getX(pointerIndex)
        val sy = event.getY(pointerIndex)
        val (wx, wy) = screenToWorld(sx, sy)

        if (isHardwareEraser || tool == "erase") {
            activePointerId = pointerId
            if (!isHardwareEraser && eraseMode == "lasso") {
                lassoMode = "erase"
                lassoPoints = arrayListOf(wx to wy)
                committedView.invalidate()
            } else {
                erasingSnapshot = items.toList()
                eraseAt(wx, wy)
            }
            return
        }

        if (tool == "sel") {
            activePointerId = pointerId
            val sb = selectionBounds
            val pad = 12f / viewState.zoom
            if (selectedIds.isNotEmpty() && sb != null &&
                wx >= sb.left - pad && wx <= sb.right + pad &&
                wy >= sb.top - pad && wy <= sb.bottom + pad
            ) {
                draggingSelection = true
                dragStartWorld = wx to wy
                dragDelta = 0f to 0f
                committedView.invalidate()
                emitState()
            } else {
                clearSelection()
                lassoMode = "sel"
                lassoPoints = arrayListOf(wx to wy)
                committedView.invalidate()
            }
            return
        }

        // Drawing stroke with Jetpack Ink front-buffered rendering
        strokeNearGestureEdge = inGestureBand(sx, sy, 20f * resources.displayMetrics.density)
        val isMark = tool == "mark"
        val kind = if (isMark) "mark" else "pen"
        val color = if (isMark) markColor else penColor
        val width = if (isMark) markWidth else penWidth
        val alpha = if (isMark) markAlpha else penAlpha
        val pressureOn = !isMark && penPressure
        val brush = NativeInkBrushes.build(kind, color, width, alpha, pressureOn)

        predictor.record(event)
        val strokeId = runCatching {
            inProgressView.startStroke(
                event = event,
                pointerId = pointerId,
                brush = brush,
                motionEventToWorldTransform = scratchScreenToWorld,
                strokeToWorldTransform = scratchIdentity,
            )
        }.getOrNull() ?: return

        activeStrokeId = strokeId
        activePointerId = pointerId
        pendingById[strokeId] = PendingStroke(
            kind = kind,
            colorHex = color,
            width = width,
            alpha = alpha,
            pressureEnabled = pressureOn,
            samples = arrayListOf(InkSample(wx, wy, event.eventTime, event.getPressure(pointerIndex), isStylus)),
        )
    }

    private fun cancelPrimaryForPinch() {
        val sid = activeStrokeId
        if (sid != null) {
            runCatching { inProgressView.cancelUnfinishedStrokes() }
            pendingById.remove(sid)
            activeStrokeId = null
            activePointerId = MotionEvent.INVALID_POINTER_ID
        }
        panning = false
        draggingSelection = false
        dragDelta = 0f to 0f
        erasingSnapshot?.let { snap ->
            items = snap.toMutableList()
            erasingSnapshot = null
            committedView.invalidate()
        }
        if (lassoPoints.isNotEmpty()) {
            lassoPoints.clear()
            committedView.invalidate()
        }
    }

    private fun handlePinchMove(event: MotionEvent) {
        val x0 = event.getX(0)
        val y0 = event.getY(0)
        val x1 = event.getX(1)
        val y1 = event.getY(1)
        val dist = max(1f, hypot(x1 - x0, y1 - y0))
        val midX = (x0 + x1) * 0.5f
        val midY = (y0 + y1) * 0.5f

        if (viewState.lock) {
            viewState = viewState.copy(
                x = viewState.x + (midX - pinchMidPrev.first),
                y = viewState.y + (midY - pinchMidPrev.second),
            )
            pinchMidPrev = midX to midY
            onViewChanged()
            return
        }

        val nextZ = (pinchZoom0 * dist / pinchDist0).coerceIn(MIN_ZOOM, MAX_ZOOM)
        val wx = (pinchMid0.first - pinchPan0.first) / pinchZoom0
        val wy = (pinchMid0.second - pinchPan0.second) / pinchZoom0
        viewState = viewState.copy(
            x = midX - wx * nextZ,
            y = midY - wy * nextZ,
            zoom = nextZ,
        )
        pinchMidPrev = midX to midY
        onViewChanged()
    }

    private fun finishGesture(event: MotionEvent) {
        pinching = false
        panning = false

        val sid = activeStrokeId
        if (sid != null) {
            val pid = if (activePointerId != MotionEvent.INVALID_POINTER_ID) activePointerId else event.getPointerId(event.actionIndex)
            runCatching { inProgressView.finishStroke(event, pid, sid) }
            activeStrokeId = null
            activePointerId = MotionEvent.INVALID_POINTER_ID
        }

        erasingSnapshot?.let { snap ->
            if (items != snap) {
                history.addLast(snap)
                if (history.size > MAX_HISTORY) history.removeFirst()
                future.clear()
                storage.saveItemsAsync(items)
                emitState()
            }
            erasingSnapshot = null
            activePointerId = MotionEvent.INVALID_POINTER_ID
        }

        if (draggingSelection) {
            val (dx, dy) = dragDelta
            draggingSelection = false
            dragDelta = 0f to 0f
            if (dx != 0f || dy != 0f) {
                commit(items.map { if (it.id in selectedIds) it.translated(dx, dy) else it })
                recomputeSelectionBounds()
            }
            committedView.invalidate()
            emitState()
        }

        if (lassoPoints.isNotEmpty()) {
            val poly = lassoPoints.toList()
            lassoPoints.clear()
            finishLasso(poly)
            committedView.invalidate()
        }

        onDrawingActive(false)
    }

    // ---- Jetpack Ink wet -> dry handoff ----

    override fun onStrokesFinished(strokes: Map<InProgressStrokeId, Stroke>) {
        if (strokes.isEmpty()) return
        val added = ArrayList<InkItem>(strokes.size)
        val scribbleErased = LinkedHashSet<String>()

        for ((id, stroke) in strokes) {
            val pending = pendingById.remove(id)
            if (pending == null || pending.samples.isEmpty()) continue

            if (scribbleEnabled && pending.kind == "pen" && isScribble(pending.samples)) {
                val hits = scribbleHits(pending.samples)
                if (hits.isNotEmpty()) {
                    scribbleErased.addAll(hits)
                    continue
                }
            }

            val item = InkItem.StrokeItem(
                id = InkItem.newId(),
                kind = pending.kind,
                colorHex = pending.colorHex,
                width = pending.width,
                alpha = pending.alpha,
                samples = pending.samples.toList(),
                pressureEnabled = pending.pressureEnabled,
            )
            // Keep Jetpack Ink's exact finished Stroke object for crisp zero-rebuild rendering
            liveStrokes[id] = stroke
            added.add(item)
        }

        if (scribbleErased.isNotEmpty()) {
            commit(items.filterNot { it.id in scribbleErased })
        } else if (added.isNotEmpty()) {
            commit(items + added)
        }

        committedView.invalidate()
        inProgressView.removeFinishedStrokes(strokes.keys)
        liveStrokes.keys.removeAll(strokes.keys)
    }

    // ---- History, selection, erasing, scribble detection ----

    private fun commit(next: List<InkItem>) {
        history.addLast(items.toList())
        if (history.size > MAX_HISTORY) history.removeFirst()
        future.clear()
        items = next.toMutableList()
        storage.saveItemsAsync(items)
        committedView.invalidate()
        emitState()
    }

    private fun clearSelection() {
        selectedIds.clear()
        selectionBounds = null
        committedView.invalidate()
        emitState()
    }

    private fun recomputeSelectionBounds() {
        val chosen = items.filter { it.id in selectedIds }
        selectionBounds = computeBounds(chosen)
    }

    private fun finishLasso(poly: List<Pair<Float, Float>>) {
        if (poly.size < 3 && lassoMode == "sel") {
            val (px, py) = poly.firstOrNull() ?: return
            val tol = 10f / viewState.zoom
            val hit = items.asReversed().firstOrNull { itemTouches(it, px, py, tol) }
            if (hit != null) {
                selectedIds = linkedSetOf(hit.id)
                recomputeSelectionBounds()
                emitState()
            }
            return
        }
        if (poly.size >= 3) {
            val hits = items.filter { itemInsidePolygon(it, poly) }.map { it.id }.toSet()
            if (hits.isNotEmpty()) {
                if (lassoMode == "erase") {
                    commit(items.filterNot { it.id in hits })
                } else {
                    selectedIds = LinkedHashSet(hits)
                    recomputeSelectionBounds()
                    emitState()
                }
            }
        }
    }

    private fun itemInsidePolygon(it: InkItem, poly: List<Pair<Float, Float>>): Boolean {
        return when (it) {
            is InkItem.TextItem -> {
                val b = it.bounds()
                pointInPolygon(b.centerX(), b.centerY(), poly)
            }
            is InkItem.StrokeItem -> {
                if (it.samples.isEmpty()) return false
                var insideCount = 0
                for (s in it.samples) {
                    if (pointInPolygon(s.x, s.y, poly)) insideCount++
                }
                insideCount.toFloat() / it.samples.size >= 0.5f
            }
        }
    }

    private fun itemTouches(it: InkItem, x: Float, y: Float, r: Float): Boolean {
        return when (it) {
            is InkItem.TextItem -> {
                val b = it.bounds()
                x >= b.left - r && x <= b.right + r && y >= b.top - r && y <= b.bottom + r
            }
            is InkItem.StrokeItem -> {
                val rr = r + it.width * 0.5f
                val s = it.samples
                if (s.isEmpty()) return false
                if (s.size == 1) return hypot(s[0].x - x, s[0].y - y) < rr
                for (i in 0 until s.lastIndex) {
                    if (pointToSegmentDistance(x, y, s[i].x, s[i].y, s[i + 1].x, s[i + 1].y) < rr) {
                        return true
                    }
                }
                false
            }
        }
    }

    private fun eraseAt(wx: Float, wy: Float) {
        val r = (eraseWidth * 0.5f) / viewState.zoom
        val pixelMode = eraseMode == "pixel"
        val out = ArrayList<InkItem>(items.size)
        var changed = false

        for (it in items) {
            if (!itemTouches(it, wx, wy, r)) {
                out.add(it)
                continue
            }
            changed = true
            if (!pixelMode || it !is InkItem.StrokeItem) continue

            val rr = r + it.width * 0.5f
            var run = ArrayList<InkSample>()
            val dense = densify(it.samples, max(r * 0.5f, 1f))
            for (s in dense) {
                if (hypot(s.x - wx, s.y - wy) < rr) {
                    if (run.size >= 2) {
                        out.add(it.copy(id = InkItem.newId(), samples = run))
                    }
                    run = ArrayList()
                } else {
                    run.add(s)
                }
            }
            if (run.size >= 2) {
                out.add(it.copy(id = InkItem.newId(), samples = run))
            }
        }
        if (changed) {
            items = out
            committedView.invalidate()
        }
    }

    private fun densify(samples: List<InkSample>, step: Float): List<InkSample> {
        if (samples.size < 2) return samples
        val out = ArrayList<InkSample>(samples.size * 2)
        out.add(samples.first())
        for (i in 1 until samples.size) {
            val a = samples[i - 1]
            val b = samples[i]
            val d = hypot(b.x - a.x, b.y - a.y)
            val n = max(1, ceil(d / step).toInt())
            for (k in 1..n) {
                val t = k.toFloat() / n
                out.add(
                    InkSample(
                        x = a.x + (b.x - a.x) * t,
                        y = a.y + (b.y - a.y) * t,
                        tMillis = a.tMillis + ((b.tMillis - a.tMillis) * t).toLong(),
                        pressure = a.pressure + (b.pressure - a.pressure) * t,
                        isStylus = b.isStylus,
                    ),
                )
            }
        }
        return out
    }

    private fun isScribble(samples: List<InkSample>): Boolean {
        if (samples.size < 12) return false
        var x0 = Float.POSITIVE_INFINITY
        var y0 = Float.POSITIVE_INFINITY
        var x1 = Float.NEGATIVE_INFINITY
        var y1 = Float.NEGATIVE_INFINITY
        var len = 0f
        for (i in samples.indices) {
            val s = samples[i]
            if (s.x < x0) x0 = s.x
            if (s.y < y0) y0 = s.y
            if (s.x > x1) x1 = s.x
            if (s.y > y1) y1 = s.y
            if (i > 0) len += hypot(s.x - samples[i - 1].x, s.y - samples[i - 1].y)
        }
        val diag = max(1f, hypot(x1 - x0, y1 - y0))
        if (len / diag < 1.5f) return false

        val cell = 20f / viewState.zoom
        val seen = HashMap<Long, Int>()
        val counts = HashMap<Long, Int>()
        var maxPasses = 0
        for (i in samples.indices) {
            val gx = floor(samples[i].x / cell).toLong()
            val gy = floor(samples[i].y / cell).toLong()
            val key = (gx shl 32) xor (gy and 0xffffffffL)
            val prev = seen[key]
            if (prev != null && i > prev + 3) {
                val next = (counts[key] ?: 0) + 1
                counts[key] = next
                if (next > maxPasses) maxPasses = next
            }
            seen[key] = i
        }
        val need = (5 - scribbleSens.roundToInt()).coerceIn(1, 4)
        return maxPasses >= need
    }

    private fun scribbleHits(samples: List<InkSample>): Set<String> {
        val r = (scribbleSens * 22f) / viewState.zoom
        val step = max(1, samples.size / 140)
        val out = LinkedHashSet<String>()
        for (it in items) {
            var i = 0
            while (i < samples.size) {
                if (itemTouches(it, samples[i].x, samples[i].y, r)) {
                    out.add(it.id)
                    break
                }
                i += step
            }
        }
        return out
    }

    // ---- Rendering & coordinate helpers ----

    private fun screenToWorld(sx: Float, sy: Float): Pair<Float, Float> {
        return ((sx - viewState.x) / viewState.zoom) to ((sy - viewState.y) / viewState.zoom)
    }

    private fun updateTransforms() {
        scratchWorldToScreen.reset()
        scratchWorldToScreen.postScale(viewState.zoom, viewState.zoom)
        scratchWorldToScreen.postTranslate(viewState.x, viewState.y)
        scratchWorldToScreen.invert(scratchScreenToWorld)
    }

    private fun onViewChanged() {
        updateTransforms()
        committedView.invalidate()
        scheduleSaveView()
        emitState()
    }

    private fun scheduleSaveView() {
        if (viewSaveScheduled) return
        viewSaveScheduled = true
        ui.postDelayed({
            viewSaveScheduled = false
            storage.saveViewAsync(viewState)
        }, 250L)
    }

    private fun anyItemVisible(): Boolean {
        val vx0 = -viewState.x / viewState.zoom
        val vy0 = -viewState.y / viewState.zoom
        val vx1 = (width - viewState.x) / viewState.zoom
        val vy1 = (height - viewState.y) / viewState.zoom
        return items.any {
            val b = it.bounds()
            b.right >= vx0 && b.left <= vx1 && b.bottom >= vy0 && b.top <= vy1
        }
    }

    private fun computeBounds(list: List<InkItem>): RectF? {
        if (list.isEmpty()) return null
        val r = RectF(list.first().bounds())
        for (i in 1 until list.size) r.union(list[i].bounds())
        return r
    }

    private fun emitState() {
        onStateChanged(buildStateJson())
    }

    private fun buildStateJson(): JSONObject {
        val o = JSONObject()
            .put("zoom", viewState.zoom.toDouble())
            .put("lock", viewState.lock)
            .put("canUndo", history.isNotEmpty())
            .put("canRedo", future.isNotEmpty())
            .put("count", items.size)
            .put("tool", tool)
        val sb = selectionBounds
        val showBar = selectedIds.isNotEmpty() && sb != null && !draggingSelection && !pinching && lassoPoints.isEmpty()
        o.put("selShow", showBar)
        if (showBar && sb != null) {
            val d = resources.displayMetrics.density
            val mx = ((sb.left + sb.right) * 0.5f * viewState.zoom + viewState.x) / d
            val top = (sb.top * viewState.zoom + viewState.y) / d - 66f
            val btm = (sb.bottom * viewState.zoom + viewState.y) / d + 24f
            o.put("selX", mx.toDouble())
            o.put("selY", (if (top < 8f) btm else top).toDouble())
        }
        return o
    }

    private fun drawItems(canvas: Canvas, list: List<InkItem>, worldToTarget: Matrix, dx: Float = 0f, dy: Float = 0f) {
        val movedMatrix = Matrix(worldToTarget)
        if (dx != 0f || dy != 0f) {
            movedMatrix.preTranslate(dx, dy)
        }
        // Pass 1: highlighters underneath all writing so ink stays crisp
        for (it in list) {
            if (it is InkItem.StrokeItem && it.kind == "mark") {
                val stroke = it.stroke() ?: continue
                val m = if (it.id in selectedIds && (dx != 0f || dy != 0f)) movedMatrix else worldToTarget
                canvas.save()
                renderer.draw(canvas, stroke, m)
                canvas.restore()
            }
        }
        // Pass 2: pen strokes
        for (it in list) {
            if (it is InkItem.StrokeItem && it.kind != "mark") {
                val stroke = it.stroke() ?: continue
                val m = if (it.id in selectedIds && (dx != 0f || dy != 0f)) movedMatrix else worldToTarget
                canvas.save()
                renderer.draw(canvas, stroke, m)
                canvas.restore()
            }
        }
        // Pass 3: text labels from Calculator / Converter
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 26f * resources.displayMetrics.density * 0.42f // calibrated to world scale
            typeface = Typeface.create("sans-serif", Typeface.NORMAL)
        }
        canvas.save()
        canvas.concat(worldToTarget)
        textPaint.textSize = 26f
        for (it in list) {
            if (it is InkItem.TextItem) {
                textPaint.color = NativeInkBrushes.parseColorSafe(it.colorHex)
                val ox = if (it.id in selectedIds) dx else 0f
                val oy = if (it.id in selectedIds) dy else 0f
                canvas.drawText(it.text, it.x + ox, it.y + oy, textPaint)
            }
        }
        canvas.restore()
    }

    private inner class CommittedInkView(context: Context) : View(context) {
        private val selFill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
            color = Color.argb(20, 139, 92, 246)
        }
        private val selStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            color = Color.parseColor("#8B5CF6")
            strokeWidth = 1.5f * resources.displayMetrics.density
            pathEffect = DashPathEffect(floatArrayOf(12f, 10f), 0f)
        }
        private val lassoFill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
        }
        private val lassoStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2f * resources.displayMetrics.density
            strokeCap = Paint.Cap.ROUND
            pathEffect = DashPathEffect(floatArrayOf(16f, 12f), 0f)
        }
        private val lassoPath = Path()

        init {
            setLayerType(LAYER_TYPE_HARDWARE, null)
        }

        override fun onDraw(canvas: Canvas) {
            canvas.drawColor(Color.BLACK)
            val vx0 = -viewState.x / viewState.zoom - 32f
            val vy0 = -viewState.y / viewState.zoom - 32f
            val vx1 = (width - viewState.x) / viewState.zoom + 32f
            val vy1 = (height - viewState.y) / viewState.zoom + 32f
            val (dx, dy) = if (draggingSelection) dragDelta else 0f to 0f

            val visible = items.filter { it ->
                val b = it.bounds()
                val ox = if (it.id in selectedIds) dx else 0f
                val oy = if (it.id in selectedIds) dy else 0f
                b.right + ox >= vx0 && b.left + ox <= vx1 && b.bottom + oy >= vy0 && b.top + oy <= vy1
            }

            drawItems(canvas, visible, scratchWorldToScreen, dx, dy)

            // Draw selection box in screen coordinates
            val sb = selectionBounds
            if (selectedIds.isNotEmpty() && sb != null) {
                val pad = 10f
                val rect = RectF(
                    (sb.left + dx) * viewState.zoom + viewState.x - pad,
                    (sb.top + dy) * viewState.zoom + viewState.y - pad,
                    (sb.right + dx) * viewState.zoom + viewState.x + pad,
                    (sb.bottom + dy) * viewState.zoom + viewState.y + pad,
                )
                canvas.drawRoundRect(rect, 12f, 12f, selFill)
                canvas.drawRoundRect(rect, 12f, 12f, selStroke)
            }

            // Draw active lasso loop
            if (lassoPoints.size > 1) {
                val isErase = lassoMode == "erase"
                val rgb = if (isErase) Color.rgb(255, 69, 58) else Color.rgb(139, 92, 246)
                lassoStroke.color = rgb
                lassoFill.color = Color.argb(26, Color.red(rgb), Color.green(rgb), Color.blue(rgb))
                lassoPath.reset()
                val first = lassoPoints.first()
                lassoPath.moveTo(first.first * viewState.zoom + viewState.x, first.second * viewState.zoom + viewState.y)
                for (i in 1 until lassoPoints.size) {
                    val p = lassoPoints[i]
                    lassoPath.lineTo(p.first * viewState.zoom + viewState.x, p.second * viewState.zoom + viewState.y)
                }
                canvas.drawPath(lassoPath, lassoFill)
                canvas.drawPath(lassoPath, lassoStroke)
            }
        }
    }

    companion object {
        private const val MIN_ZOOM = 0.15f
        private const val MAX_ZOOM = 6f
        private const val MAX_HISTORY = 10
    }
}
