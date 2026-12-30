package bg.taxfiller.engine

import bg.taxfiller.engine.rules.ObligationDate
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** TX03: the dates of obligations of tax year 2026, statutory and effective, against the calendar of the skill (section 4). */
class ObligationDatesTest {
    private fun due(dates: List<ObligationDate>) = dates.map { it.due.toString() }

    @Test
    fun `the annual return is due on 30 April 2027 and ends on 5 May`() {
        val date = ObligationFixtures.dates("annual_return").single()
        assertThat(date.due).isEqualTo(LocalDate.of(2027, 4, 30))
        assertThat(date.effective).isEqualTo(LocalDate.of(2027, 5, 5))
    }

    @Test
    fun `quarterly advance tax has three dates and never a fourth, the final tax of a non-resident has four`() {
        assertThat(due(ObligationFixtures.dates("advance_tax"))).containsExactly("2026-04-30", "2026-07-31", "2026-10-31")
        assertThat(ObligationFixtures.dates("nonresident_final_tax").map { it.period })
            .containsExactly("2026-Q1", "2026-Q2", "2026-Q3", "2026-Q4")
    }

    @Test
    fun `monthly contributions run from the month of the start to the month of the end`() {
        val answers = mapOf("activity_from" to "2026-04-13", "activity_until" to "2026-06-30")
        assertThat(
            due(ObligationFixtures.dates("monthly_contributions", answers)),
        ).containsExactly("2026-05-25", "2026-06-25", "2026-07-25")
        assertThat(ObligationFixtures.dates("monthly_contributions")).hasSize(12)
    }

    @Test
    fun `a start in a later year leaves no monthly date of this one`() {
        assertThat(ObligationFixtures.dates("monthly_contributions", mapOf("activity_from" to "2027-02-01"))).isEmpty()
    }

    @Test
    fun `a term from an event needs its date`() {
        assertThat(ObligationFixtures.dates("inheritance_declaration")).isEmpty()
        val date = ObligationFixtures.dates("inheritance_declaration", mapOf("death_on" to "2026-08-20")).single()
        assertThat(date.due).isEqualTo(LocalDate.of(2027, 2, 20))
        assertThat(date.effective).isEqualTo(LocalDate.of(2027, 2, 22))
        assertThat(date.period).isNull()
    }

    @Test
    fun `an inherited vehicle has the term of the inheritance, not the two months of a bought one`() {
        val date = ObligationFixtures.dates("vehicle_inherited_declaration", mapOf("death_on" to "2026-03-01")).single()
        assertThat(date.due).isEqualTo(LocalDate.of(2026, 9, 1))
    }

    @Test
    fun `tax withheld on request in the fourth quarter has its own date`() {
        assertThat(due(ObligationFixtures.dates("payer_tax_declaration")))
            .containsExactly("2026-04-30", "2026-07-31", "2026-10-31", "2027-01-31")
    }

    @Test
    fun `a correction is possible until 30 September 2027 and has no fine of its own`() {
        val date = ObligationFixtures.dates("return_correction").single()
        assertThat(date.due).isEqualTo(LocalDate.of(2027, 9, 30))
        assertThat(date.penalty).isNull()
    }

    @Test
    fun `every date ends on or after its statutory day, in order, and every obligation without one has a note`() {
        ObligationFixtures.PACK.obligations.forEach { o ->
            val dates = ObligationFixtures.dates(o.key)
            assertThat(dates).describedAs(o.key).allSatisfy { assertThat(it.effective).isAfterOrEqualTo(it.due) }
            assertThat(dates.map { it.effective }).describedAs(o.key).isSorted()
            if (dates.isEmpty() && o.event == null) assertThat(o.note).describedAs(o.key).isNotNull()
        }
    }
}
