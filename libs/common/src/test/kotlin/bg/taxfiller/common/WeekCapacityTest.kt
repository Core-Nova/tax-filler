package bg.taxfiller.common

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

class WeekCapacityTest {
    private val monday = LocalDate.of(2026, 12, 7)
    private val eight = BigDecimal("8")

    @Test
    fun `a week without absences is five working days`() {
        val week = WeekCapacity.of(monday, eight, emptyList(), BigDecimal("12.50"))
        week.capacityHours.compareTo(BigDecimal("40")) shouldBe 0
        week.absenceHours.compareTo(BigDecimal.ZERO) shouldBe 0
        week.plannedHours shouldBe BigDecimal("12.50")
    }

    @Test
    fun `absent working days are taken off, weekend days are not`() {
        val away = listOf(AbsenceDays(monday.minusDays(2), monday.plusDays(1)), AbsenceDays(monday.plusDays(5), monday.plusDays(6)))
        val week = WeekCapacity.of(monday, eight, away, BigDecimal.ZERO)
        week.absenceHours.compareTo(BigDecimal("16")) shouldBe 0
        week.capacityHours.compareTo(BigDecimal("24")) shouldBe 0
    }

    @Test
    fun `any period counts its working days less absences`() {
        val away = listOf(AbsenceDays(monday.plusDays(8), monday.plusDays(8)))
        val period = WeekCapacity.available(monday.plusDays(3), monday.plusDays(9), eight, away)
        period.capacityHours.compareTo(BigDecimal("32")) shouldBe 0
        period.absenceHours.compareTo(BigDecimal("8")) shouldBe 0
    }

    @Test
    fun `hours left are the budget less the time spent, never below zero`() {
        WeekCapacity.hoursLeft(BigDecimal("10"), BigDecimal("4.5")) shouldBe BigDecimal("5.5")
        WeekCapacity.hoursLeft(BigDecimal("10"), BigDecimal("12")).compareTo(BigDecimal.ZERO) shouldBe 0
        WeekCapacity.hoursLeft(null, BigDecimal("3")) shouldBe BigDecimal.ZERO
        WeekCapacity.hoursLeft(BigDecimal("6"), null) shouldBe BigDecimal("6")
        WeekCapacity.mondayOf(monday.plusDays(6)) shouldBe monday
    }
}
