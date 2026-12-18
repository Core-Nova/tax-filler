package bg.taxfiller.work

import bg.taxfiller.work.model.TimeRounding
import bg.taxfiller.work.model.TimeRoundingMode
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** AF24: the firm's rounding of a timer's time. */
class TimeRoundingTest {
    private fun up(step: Int) = TimeRounding(step, TimeRoundingMode.UP)

    private fun nearest(step: Int) = TimeRounding(step, TimeRoundingMode.NEAREST)

    @Test
    fun `up goes to the next step and a started timer is worth at least one step`() {
        up(1).minutesOf(61) shouldBe 2
        up(1).minutesOf(60) shouldBe 1
        up(15).minutesOf(1) shouldBe 15
        up(15).minutesOf(900) shouldBe 15
        up(15).minutesOf(901) shouldBe 30
        up(6).minutesOf(1470) shouldBe 30
    }

    @Test
    fun `nearest goes to the closest step, half a step up, and never below one step`() {
        nearest(15).minutesOf(7 * 60) shouldBe 15
        nearest(15).minutesOf(7 * 60 + 29) shouldBe 15
        nearest(15).minutesOf(7 * 60 + 30) shouldBe 15
        nearest(15).minutesOf(22 * 60 + 29) shouldBe 15
        nearest(15).minutesOf(22 * 60 + 30) shouldBe 30
        nearest(15).minutesOf(37 * 60 + 29) shouldBe 30
        nearest(15).minutesOf(37 * 60 + 30) shouldBe 45
        nearest(15).minutesOf(30) shouldBe 15
        nearest(60).minutesOf(29 * 60) shouldBe 60
    }

    @Test
    fun `nothing run is nothing to log and a day is the most an entry holds`() {
        up(15).minutesOf(0) shouldBe 0
        up(15).minutesOf(-5) shouldBe 0
        up(15).minutesOf(40L * 3600) shouldBe 1440
        nearest(60).minutesOf(30L * 3600) shouldBe 1440
    }
}
