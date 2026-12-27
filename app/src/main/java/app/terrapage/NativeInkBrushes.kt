package app.terrapage

import android.graphics.Color
import androidx.ink.brush.Brush
import androidx.ink.brush.BrushFamily
import androidx.ink.brush.StockBrushes
import kotlin.math.roundToInt

/**
 * Jetpack Ink brush builders for TerraPage's single-scratchpad canvas.
 *
 * Uses official AndroidX Ink 1.0.0 public APIs (Apache 2.0):
 * - Pressure-sensitive pen (`StockBrushes.pressurePen()`)
 * - Uniform-width marker fallback when stylus pressure is turned off (`StockBrushes.marker()`)
 * - Semi-transparent highlighter (`StockBrushes.highlighter()`, drawn under pen strokes)
 */
object NativeInkBrushes {

    private val pressurePenFamily: BrushFamily by lazy {
        StockBrushes.pressurePen()
    }

    private val plainPenFamily: BrushFamily by lazy {
        StockBrushes.marker()
    }

    private val highlighterFamily: BrushFamily by lazy {
        StockBrushes.highlighter()
    }

    fun build(
        kind: String,
        colorHex: String,
        width: Float,
        alpha: Float,
        pressureEnabled: Boolean = true,
    ): Brush {
        val base = parseColorSafe(colorHex)
        val a = (alpha.coerceIn(0.05f, 1f) * 255f).roundToInt().coerceIn(1, 255)
        val argb = Color.argb(a, Color.red(base), Color.green(base), Color.blue(base))
        val safeWidth = width.coerceIn(0.5f, 80f)
        val epsilon = (safeWidth * 0.04f).coerceIn(0.05f, 0.5f)
        val family = when (kind) {
            "mark" -> highlighterFamily
            else -> if (pressureEnabled) pressurePenFamily else plainPenFamily
        }
        return Brush.createWithColorIntArgb(
            family = family,
            colorIntArgb = argb,
            size = safeWidth,
            epsilon = epsilon,
        )
    }

    fun parseColorSafe(raw: String): Int {
        val s = raw.trim()
        if (s == "ink" || s.isEmpty()) return Color.parseColor("#f5f5f7")
        return runCatching { Color.parseColor(s) }.getOrElse { Color.parseColor("#f5f5f7") }
    }
}
