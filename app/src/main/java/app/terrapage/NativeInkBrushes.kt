package app.terrapage

import android.annotation.SuppressLint
import android.graphics.Color
import androidx.ink.brush.Brush
import androidx.ink.brush.BrushBehavior
import androidx.ink.brush.BrushFamily
import androidx.ink.brush.BrushTip
import androidx.ink.brush.EasingFunction
import androidx.ink.brush.ExperimentalInkCustomBrushApi
import androidx.ink.brush.InputToolType
import androidx.ink.brush.StockBrushes
import kotlin.math.roundToInt

/**
 * Jetpack Ink brush builders for TerraPage's single-scratchpad canvas.
 *
 * Uses official AndroidX Ink 1.0.0 APIs (Apache 2.0):
 * - Pressure-sensitive pen (stylus only; finger/mouse draws at constant width)
 * - Semi-transparent marker highlighter (drawn in an under-ink pass so text stays crisp)
 */
@SuppressLint("RestrictedApi")
@OptIn(ExperimentalInkCustomBrushApi::class)
object NativeInkBrushes {

    private val pressureBehavior: BrushBehavior by lazy {
        BrushBehavior(
            source = BrushBehavior.Source.NORMALIZED_PRESSURE,
            target = BrushBehavior.Target.SIZE_MULTIPLIER,
            sourceValueRangeStart = 0f,
            sourceValueRangeEnd = 1f,
            targetModifierRangeStart = 0.35f,
            targetModifierRangeEnd = 1.45f,
            sourceOutOfRangeBehavior = BrushBehavior.OutOfRange.CLAMP,
            responseCurve = EasingFunction.Predefined.EASE_OUT,
            responseTimeMillis = 16L,
            enabledToolTypes = setOf(InputToolType.STYLUS),
        )
    }

    private val pressurePenFamily: BrushFamily by lazy {
        BrushFamily(
            tip = BrushTip(behaviors = listOf(pressureBehavior)),
            clientBrushFamilyId = "terrapage:pressure-pen:v1",
        )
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
