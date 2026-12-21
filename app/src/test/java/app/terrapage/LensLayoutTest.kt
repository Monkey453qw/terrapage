package app.terrapage

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class LensLayoutTest {
    private fun checkInside(b: LensBox, w: Int, h: Int) {
        assertTrue("left must be non-negative", b.left >= 0)
        assertTrue("top must be non-negative", b.top >= 0)
        assertTrue("width must be positive", b.width >= 1)
        assertTrue("height must be positive", b.height >= 1)
        assertTrue("card must fit on the right", b.left + b.width <= w)
        assertTrue("card must fit at the bottom", b.top + b.height <= h)
    }

    @Test
    fun portraitCardStaysInsideScreen() {
        val w = 800
        val h = 1280
        val b = LensLayout.compute(w, h, 1f)
        checkInside(b, w, h)
        assertEquals(340, b.width)
        assertTrue(b.height >= 240)
        assertTrue(b.left >= 12)
        assertTrue(b.top >= 12)
    }

    @Test
    fun landscapeCardShrinksAndStaysReachable() {
        val w = 1280
        val h = 600
        val d = 2f
        val b = LensLayout.compute(w, h, d)
        checkInside(b, w, h)
        val margin = LensLayout.dp(12, d)
        assertTrue(b.left >= margin)
        assertTrue(b.top >= margin)
        assertTrue(b.top + b.height <= h - margin)
        assertTrue(b.height <= h - margin * 2)
    }

    @Test
    fun resizeFromPortraitToLandscapeMovesAndResizesCard() {
        val portrait = LensLayout.compute(800, 1280, 2f)
        val landscape = LensLayout.compute(1280, 800, 2f)
        checkInside(portrait, 800, 1280)
        checkInside(landscape, 1280, 800)
        assertNotEquals(portrait.top, landscape.top)
        assertNotEquals(portrait.height, landscape.height)
    }

    @Test
    fun tinyScreenClampsWithoutGoingOutside() {
        val w = 100
        val h = 120
        val b = LensLayout.compute(w, h, 3f)
        checkInside(b, w, h)
        val tiny = LensLayout.compute(8, 8, 1f)
        checkInside(tiny, 8, 8)
    }
}
