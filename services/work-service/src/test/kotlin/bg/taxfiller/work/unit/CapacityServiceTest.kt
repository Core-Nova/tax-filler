package bg.taxfiller.work.unit

import bg.taxfiller.work.entity.MemberAbsenceRow
import bg.taxfiller.work.model.CapacityLine
import bg.taxfiller.work.model.CapacityQuery
import bg.taxfiller.work.model.CapacitySettings
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.CapacitySettingStore
import bg.taxfiller.work.repository.MemberCalendar
import bg.taxfiller.work.repository.PlanningReader
import bg.taxfiller.work.service.CapacityService
import bg.taxfiller.work.service.CapacityStores
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** AF36: capacity per member and ISO week, decimal hours, absences, planned hours of open jobs and the settings. */
class CapacityServiceTest {
    private val settings = mock(CapacitySettingStore::class.java)
    private val calendar = mock(MemberCalendar::class.java)
    private val planning = mock(PlanningReader::class.java)
    private val store = MockStore()
    private val service = CapacityService(inlineTransactions(), CapacityStores(settings, calendar), planning, store.store, BigDecimal(8))
    private val caller = member(UUID.randomUUID().toString(), "partner")
    private val ana = UUID.randomUUID().toString()
    private val monday = LocalDate.of(2027, 3, 1)

    init {
        `when`(settings.settings(FIRM)).thenReturn(CapacitySettings(null, emptyMap()))
        `when`(calendar.activeMembers(FIRM)).thenReturn(listOf(ana))
    }

    private fun job(
        due: String,
        budget: String?,
        spent: String?,
        preparer: String = ana,
        status: String = JobKind.IN_PROGRESS,
    ) = store.rows.toRow(
        aRecord(
            status,
            """{"preparerId":"$preparer","due":"$due"${budget?.let {
                ""","budgetHours":$it"""
            } ?: ""}${spent?.let { ""","spentHours":$it""" } ?: ""}}""",
        ),
    )

    private fun report(
        from: LocalDate? = monday,
        to: LocalDate? = monday.plusDays(6),
        member: UUID? = null,
    ): List<CapacityLine> = service.report(caller, CapacityQuery(from, to, member))

    private fun BigDecimal.shouldEqual(text: String) = (compareTo(BigDecimal(text)) == 0) shouldBe true

    @Test
    fun `a week with no absence is five days of the daily hours`() {
        val line = report().single()
        line.memberId shouldBe ana
        line.week shouldBe "2027-W09"
        line.capacityHours.shouldEqual("40")
        line.absenceHours.shouldEqual("0")
        line.plannedHours.shouldEqual("0")
    }

    @Test
    fun `absence days take whole days off the capacity`() {
        val absence = MemberAbsenceRow(FIRM, UUID.randomUUID(), UUID.randomUUID(), monday.plusDays(1), monday.plusDays(2), null)
        `when`(calendar.absences(FIRM, monday, monday.plusDays(6))).thenReturn(listOf(ana to absence))
        val line = report().single()
        line.capacityHours.shouldEqual("24")
        line.absenceHours.shouldEqual("16")
    }

    @Test
    fun `a weekend absence takes nothing`() {
        val absence = MemberAbsenceRow(FIRM, UUID.randomUUID(), UUID.randomUUID(), monday.plusDays(5), monday.plusDays(6), null)
        `when`(calendar.absences(FIRM, monday, monday.plusDays(6))).thenReturn(listOf(ana to absence))
        report().single().capacityHours.shouldEqual("40")
    }

    @Test
    fun `another member's absence is not mine`() {
        val absence = MemberAbsenceRow(FIRM, UUID.randomUUID(), UUID.randomUUID(), monday, monday.plusDays(4), null)
        `when`(calendar.absences(FIRM, monday, monday.plusDays(6))).thenReturn(listOf(UUID.randomUUID().toString() to absence))
        report().single().absenceHours.shouldEqual("0")
    }

    @Test
    fun `planned hours are the budget not yet spent of open jobs due that week`() {
        `when`(planning.openJobsDue(FIRM, monday, monday.plusDays(6))).thenReturn(
            listOf(job("2027-03-03", "10", "2.50"), job("2027-03-05", "4.25", null), job("2027-03-04", null, "5")),
        )
        report().single().plannedHours.shouldEqual("11.75")
    }

    @Test
    fun `an overspent job plans nothing and never a negative amount`() {
        `when`(
            planning.openJobsDue(FIRM, monday, monday.plusDays(6)),
        ).thenReturn(listOf(job("2027-03-03", "5", "7"), job("2027-03-04", "3", "1")))
        report().single().plannedHours.shouldEqual("2")
    }

    @Test
    fun `a job due in another week is planned in that week only`() {
        val twoWeeks = monday.plusDays(13)
        `when`(planning.openJobsDue(FIRM, monday, twoWeeks)).thenReturn(listOf(job("2027-03-03", "10", null), job("2027-03-10", "6", null)))
        val lines = report(to = twoWeeks)
        lines.map { it.week } shouldBe listOf("2027-W09", "2027-W10")
        lines[0].plannedHours.shouldEqual("10")
        lines[1].plannedHours.shouldEqual("6")
    }

    @Test
    fun `a preparer who is not an active member still gets a line`() {
        val guest = UUID.randomUUID().toString()
        `when`(planning.openJobsDue(FIRM, monday, monday.plusDays(6))).thenReturn(listOf(job("2027-03-03", "3", null, preparer = guest)))
        val lines = report()
        lines.map { it.memberId }.toSet() shouldBe setOf(ana, guest)
        lines.first { it.memberId == guest }.plannedHours.shouldEqual("3")
    }

    @Test
    fun `asking for one member reports that member only`() {
        val other = UUID.randomUUID()
        report(member = other).single().memberId shouldBe other.toString()
    }

    @Test
    fun `a member's own weekly hours set the day to a fifth`() {
        `when`(settings.settings(FIRM)).thenReturn(CapacitySettings(BigDecimal(30), mapOf(ana to BigDecimal(20))))
        report().single().capacityHours.shouldEqual("20")
    }

    @Test
    fun `the firm default applies to a member with none of their own`() {
        `when`(settings.settings(FIRM)).thenReturn(CapacitySettings(BigDecimal(30), emptyMap()))
        report().single().capacityHours.shouldEqual("30")
    }

    @Test
    fun `decimal hours do not drift when a week is divided into days`() {
        `when`(settings.settings(FIRM)).thenReturn(CapacitySettings(null, mapOf(ana to BigDecimal("37.5"))))
        report().single().capacityHours.shouldEqual("37.5")
    }

    @Test
    fun `a range starting midweek begins on that week's Monday`() {
        report(from = monday.plusDays(3), to = monday.plusDays(4)).single().week shouldBe "2027-W09"
    }

    @Test
    fun `both ends are required and the end is not before the start`() {
        shouldThrow<ValidationFailedException> { report(from = null) }.problems() shouldBe listOf("from" to "required")
        shouldThrow<ValidationFailedException> { report(to = null) }.problems() shouldBe listOf("to" to "required")
        shouldThrow<ValidationFailedException> { report(to = monday.minusDays(1)) }.problems() shouldBe listOf("to" to "before_start")
    }

    @Test
    fun `at most 26 weeks are reported`() {
        report(to = monday.plusWeeks(26).minusDays(1)).size shouldBe 26
        shouldThrow<ValidationFailedException> { report(to = monday.plusWeeks(26)) }.problems() shouldBe listOf("to" to "too_long")
    }
}
