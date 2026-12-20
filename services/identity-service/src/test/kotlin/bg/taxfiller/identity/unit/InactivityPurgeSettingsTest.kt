package bg.taxfiller.identity.unit

import bg.taxfiller.identity.model.InactivityPurgeSettings
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

/** V17: the times of the inactivity purge from the configured days; no Spring, no database, fixed instants. */
class InactivityPurgeSettingsTest {
    private val now = Instant.parse("2027-03-01T09:00:00Z")
    private val settings = InactivityPurgeSettings(periodDays = 730, warningDays = 30)

    @Test
    fun `the warning is due warning-days before the period ends, deletion when the period has passed`() {
        settings.warnFrom(now) shouldBe now.minus(Duration.ofDays(700))
        settings.cutoff(now) shouldBe now.minus(Duration.ofDays(730))
    }

    @Test
    fun `deletion is never sooner than warning-days after the e-mail, nor before the whole period`() {
        settings.deleteAfter(now, now.minus(Duration.ofDays(700))) shouldBe now.plus(Duration.ofDays(30))
        settings.deleteAfter(now, now.minus(Duration.ofDays(900))) shouldBe now.plus(Duration.ofDays(30))
        settings.deleteAfter(now, now.minus(Duration.ofDays(690))) shouldBe now.plus(Duration.ofDays(40))
    }

    @Test
    fun `a warning as long as the period, or no days at all, is refused at start`() {
        shouldThrow<IllegalArgumentException> { InactivityPurgeSettings(periodDays = 30, warningDays = 30) }
        shouldThrow<IllegalArgumentException> { InactivityPurgeSettings(periodDays = 0, warningDays = 0) }
        shouldThrow<IllegalArgumentException> { InactivityPurgeSettings(periodDays = 730, warningDays = 0) }
        shouldThrow<IllegalArgumentException> { InactivityPurgeSettings(batchSize = 0) }
    }
}
