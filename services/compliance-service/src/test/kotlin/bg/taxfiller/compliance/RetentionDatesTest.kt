package bg.taxfiller.compliance

import bg.taxfiller.compliance.model.RetentionDates
import bg.taxfiller.compliance.model.RetentionPolicy
import bg.taxfiller.compliance.model.ValidationFailedException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.Period

/** The dates `keepUntil` comes from: later only, at most the allowed time on top, whichever start is later. */
class RetentionDatesTest {
    private val policy = RetentionPolicy(Period.ofYears(5), Period.ofYears(2))
    private val today = LocalDate.parse("2027-03-10")
    private val kept = RetentionDates(baseUntil = LocalDate.parse("2031-06-30"))

    private fun code(work: () -> Unit): String {
        @Suppress("UNCHECKED_CAST")
        val errors = shouldThrow<ValidationFailedException> { work() }.extensions["errors"] as List<Map<String, String>>
        return "${errors.single()["field"]} ${errors.single()["code"]}"
    }

    @Test
    fun `a longer term goes to two years on top of the period and never back`() {
        val longest = policy.longer(kept, LocalDate.parse("2033-06-30"))
        longest.keepUntil shouldBe LocalDate.parse("2033-06-30")
        longest.baseUntil shouldBe kept.baseUntil
        code { policy.longer(kept, LocalDate.parse("2033-07-01")) } shouldBe "keepUntil too_late"
        code { policy.longer(kept, LocalDate.parse("2031-06-30")) } shouldBe "keepUntil not_later"
        code { policy.longer(kept, LocalDate.parse("2030-01-01")) } shouldBe "keepUntil not_later"
        // the two years are one allowance, not one per request
        code { policy.longer(longest, LocalDate.parse("2033-07-01")) } shouldBe "keepUntil too_late"
        code { policy.longer(longest, LocalDate.parse("2032-06-30")) } shouldBe "keepUntil not_later"
        code { policy.longer(RetentionDates(), LocalDate.parse("2033-01-01")) } shouldBe "keepUntil no_end_date"
    }

    @Test
    fun `counting from a calendar year moves the end only when that is later`() {
        val moved = policy.countedFrom(kept, LocalDate.parse("2028-01-01"), today)
        moved.keepUntil shouldBe LocalDate.parse("2033-01-01")
        policy.longer(moved, LocalDate.parse("2035-01-01")).keepUntil shouldBe LocalDate.parse("2035-01-01")
        code { policy.countedFrom(kept, LocalDate.parse("2026-01-01"), today) } shouldBe "countFrom not_later"
        code { policy.countedFrom(kept, LocalDate.parse("2027-02-01"), today) } shouldBe "countFrom not_year_start"
        code { policy.countedFrom(kept, LocalDate.parse("2029-01-01"), today) } shouldBe "countFrom too_late"
    }

    @Test
    fun `a longer term already set is not lost when the start moves`() {
        val longest = policy.longer(kept, LocalDate.parse("2033-06-30"))
        val moved = policy.countedFrom(longest, LocalDate.parse("2028-01-01"), today)
        moved.baseUntil shouldBe LocalDate.parse("2033-01-01")
        moved.keepUntil shouldBe LocalDate.parse("2033-06-30")
    }

    @Test
    fun `an active client's file has no end, and gets the later one when the relationship ends`() {
        val active = policy.countedFrom(RetentionDates(), LocalDate.parse("2028-01-01"), today)
        active.keepUntil shouldBe null
        policy.ended(active, LocalDate.parse("2032-04-01")).keepUntil shouldBe LocalDate.parse("2033-01-01")
        policy.ended(active, LocalDate.parse("2035-04-01")).keepUntil shouldBe LocalDate.parse("2035-04-01")
        policy.ended(active, LocalDate.parse("2032-04-01")).resumed().keepUntil shouldBe null
    }
}
