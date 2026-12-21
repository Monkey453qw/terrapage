package app.terrapage

/** Size and position of the floating Google Lens card. Pure math, no Android views. */
data class LensBox(val left: Int, val top: Int, val width: Int, val height: Int)

object LensLayout {
    fun dp(v: Int, density: Float): Int {
        val d = if (density > 0f && density.isFinite()) density else 1f
        return (v * d + 0.5f).toInt()
    }

    /** Fit the whole card inside the screen with a margin on every side. */
    fun compute(width: Int, height: Int, density: Float): LensBox {
        val w = maxOf(1, width)
        val h = maxOf(1, height)
        val d = if (density > 0f && density.isFinite()) density else 1f
        val margin = minOf(dp(12, d), w / 6, h / 6)
        val availW = maxOf(1, w - margin * 2)
        val availH = maxOf(1, h - margin * 2)
        val tablet = w / d >= 700f
        val share = if (tablet) 0.72f else 0.62f
        val cw = minOf(dp(340, d), availW).coerceAtLeast(1)
        val minH = minOf(dp(240, d), availH).coerceAtLeast(1)
        val wantedH = maxOf(minH, minOf((h * share).toInt(), availH))
        val ch = wantedH.coerceIn(1, availH)
        val maxTop = maxOf(margin, h - margin - ch)
        val top = ((h - ch) * 0.42f).toInt().coerceIn(margin, maxTop)
        val left = margin.coerceIn(0, maxOf(0, w - cw))
        return LensBox(left, top, cw, ch)
    }
}
