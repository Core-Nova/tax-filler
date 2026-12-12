package bg.taxfiller.records

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate

/** Who covers on a day (AF05): the dates, a cover who is away too, two people covering each other, and refusals. */
class AbsenceCoverTest {
    private val today = LocalDate.parse("2026-12-14")
    private val everyone = { _: String -> true }

    private fun away(
        member: String,
        cover: String?,
        from: LocalDate = today,
        to: LocalDate = today,
    ) = CoveredAbsence(member, from, to, cover)

    private fun cover(
        vararg absences: CoveredAbsence,
        mayTake: (String) -> Boolean = everyone,
    ) = AbsenceCover.coverOn(today, "anna", absences.toList(), mayTake)

    @Test
    fun `the cover takes over on the first and the last day, not before or after`() {
        cover() shouldBe null
        cover(away("anna", "boris")) shouldBe "boris"
        cover(away("anna", "boris", from = today, to = today.plusDays(5))) shouldBe "boris"
        cover(away("anna", "boris", from = today.minusDays(5), to = today)) shouldBe "boris"
        cover(away("anna", "boris", from = today.minusDays(5), to = today.minusDays(1))) shouldBe null
        cover(away("anna", "boris", from = today.plusDays(1), to = today.plusDays(5))) shouldBe null
        cover(away("boris", "anna")) shouldBe null
    }

    @Test
    fun `without a cover who may take it the work stays`() {
        cover(away("anna", null)) shouldBe null
        cover(away("anna", "boris")) { it != "boris" } shouldBe null
        cover(away("anna", null), away("anna", "boris")) shouldBe "boris"
        cover(away("anna", "boris"), away("anna", "vera")) { it != "boris" } shouldBe "vera"
    }

    @Test
    fun `a cover who is away hands on once, and never in a loop`() {
        cover(away("anna", "boris"), away("boris", "vera")) shouldBe "vera"
        cover(away("anna", "boris"), away("boris", null)) shouldBe null
        cover(away("anna", "boris"), away("boris", "vera"), away("vera", "georgi")) shouldBe null
        cover(away("anna", "boris"), away("boris", "vera")) { it != "vera" } shouldBe null
        cover(away("anna", "boris"), away("boris", "vera")) { it != "boris" } shouldBe null
        cover(away("anna", "boris"), away("boris", "anna")) shouldBe null
        cover(away("anna", "anna")) shouldBe null
        cover(away("anna", "boris"), away("boris", "vera", from = today.plusDays(1), to = today.plusDays(1))) shouldBe "boris"
    }

    @Test
    fun `the day is the firm's, not UTC's`() {
        AbsenceCover.dayOf(Instant.parse("2026-12-13T21:59:59Z")) shouldBe LocalDate.parse("2026-12-13")
        AbsenceCover.dayOf(Instant.parse("2026-12-13T22:00:00Z")) shouldBe today
        AbsenceCover.dayOf(Instant.parse("2026-07-13T21:00:00Z")) shouldBe LocalDate.parse("2026-07-14")
    }
}
