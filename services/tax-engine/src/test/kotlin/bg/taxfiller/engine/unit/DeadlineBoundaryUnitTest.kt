package bg.taxfiller.engine.unit

import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.DeadlineService
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.math.BigDecimal
import java.time.LocalDate

/** The edges of what `deadlines.yaml` accepts: the value just inside is loaded, the value just outside is refused. */
class DeadlineBoundaryUnitTest {
    private val base = DeadlineCalendarUnitTest.BASE

    private fun reason(yaml: String): String {
        val e = shouldThrow<IllegalArgumentException> { DeadlinePack.parse(yaml) }
        return generateSequence<Throwable>(e) { it.cause }.last().message ?: ""
    }

    private fun due(
        yaml: String,
        rule: String,
        period: String,
    ) = bg.taxfiller.engine.rules.DeadlineCalendar
        .occurrences(DeadlinePack.parse(yaml))
        .single { it.rule.key == rule && it.period == period }
        .due

    @Test
    fun `zero and twenty-four months after the period are accepted, twenty-five is not`() {
        val vat = "{ monthsAfterPeriod: 1, day: 14 }"
        due(base.replace(vat, "{ monthsAfterPeriod: 0, day: 14 }\n    duringPeriod: true"), "vat", "2031-01") shouldBe
            LocalDate.parse("2031-01-14")
        due(base.replace(vat, "{ monthsAfterPeriod: 24, day: 14 }"), "vat", "2031-01") shouldBe LocalDate.parse("2033-01-14")
        reason(base.replace(vat, "{ monthsAfterPeriod: 25, day: 14 }")) shouldContain "monthsAfterPeriod must be 0 to 24"
        reason(base.replace(vat, "{ monthsAfterPeriod: -1, day: 14 }")) shouldContain "monthsAfterPeriod must be 0 to 24"
    }

    @Test
    fun `day one and day thirty-one are accepted, thirty-two is not, and last is the month end`() {
        due(base.replace("{ monthsAfterPeriod: 4, day: 30 }", "{ monthsAfterPeriod: 3, day: 1 }"), "annual", "2031") shouldBe
            LocalDate.parse("2032-03-01")
        due(base.replace("{ monthsAfterPeriod: 4, day: 30 }", "{ monthsAfterPeriod: 3, day: 31 }"), "annual", "2031") shouldBe
            LocalDate.parse("2032-03-31")
        reason(base.replace("{ monthsAfterPeriod: 4, day: 30 }", "{ monthsAfterPeriod: 3, day: 32 }")) shouldContain "day must be 1 to 31"
        due(base.replace("{ monthsAfterPeriod: 4, day: 30 }", "{ monthsAfterPeriod: 4, day: last }"), "annual", "2031") shouldBe
            LocalDate.parse("2032-04-30")
    }

    @Test
    fun `quarters one and four are valid, zero and five are not, and a single quarter is enough`() {
        DeadlinePack.parse(base.replace("quarters: [3, 1]", "quarters: [4]")).deadlines[1].quarters shouldBe listOf(4)
        reason(base.replace("quarters: [3, 1]", "quarters: [0]")) shouldContain "distinct numbers 1 to 4"
        reason(base.replace("quarters: [3, 1]", "quarters: [2, 5]")) shouldContain "distinct numbers 1 to 4"
    }

    @Test
    fun `the quarter's last month decides the date, so Q2 and Q4 land in July and January`() {
        val all = base.replace("    quarters: [3, 1]\n", "")
        due(all, "advance", "2031-Q2") shouldBe LocalDate.parse("2031-07-30")
        due(all, "advance", "2031-Q4") shouldBe LocalDate.parse("2032-01-30")
    }

    @Test
    fun `a fine range may have min equal to max and max equal to repeatMax, and zero is an amount`() {
        val same = base.replace("min: '10.00', max: '100.00', repeatMax: '200.00'", "min: '100.00', max: '100.00', repeatMax: '100.00'")
        DeadlinePack
            .parse(same)
            .penalties
            .single()
            .min shouldBe BigDecimal("100.00")
        val zero = base.replace("min: '10.00', max: '100.00', repeatMax: '200.00'", "min: '0.00', max: '0', repeatMax: '0.00'")
        DeadlinePack
            .parse(zero)
            .penalties
            .single()
            .max
            ?.signum() shouldBe 0
        reason(base.replace("max: '100.00', repeatMax: '200.00'", "max: '100.00', repeatMax: '99.99'")) shouldContain "repeatMax below max"
        reason(base.replace("min: '10.00', max: '100.00'", "min: '100.01', max: '100.00'")) shouldContain "min above max"
    }

    @Test
    fun `a fine with only a minimum needs verify, a fine with one amount and verify is fine`() {
        val onlyMin = base.replace("min: '10.00', max: '100.00', repeatMax: '200.00', verify: true", "min: '10.00', verify: true")
        DeadlinePack
            .parse(onlyMin)
            .penalties
            .single()
            .max
            .shouldBeNull()
        reason(base.replace("min: '10.00', max: '100.00', repeatMax: '200.00', verify: true", "min: '10.00', verify: false")) shouldContain
            "has no amount and is not marked verify"
    }

    @Test
    fun `a fine and a correction need a legal reference and a snake case key`() {
        reason(base.replace("key: late, legalRef: 'Art. 4'", "key: late, legalRef: ''")) shouldContain "penalty late needs a legalRef"
        reason(
            base.replace("key: late, legalRef: 'Art. 4'", "key: Late, legalRef: 'Art. 4'").replace("penalty: late", "penalty: Late"),
        ) shouldContain
            "penalty key 'Late' is not snake_case"
        reason(base.replace("legalRef: 'Art. 5'", "legalRef: ''")) shouldContain "correction annual needs a legalRef"
        reason(base.replace("key: late", "key: 1late").replace("penalty: late", "penalty: 1late")) shouldContain "is not snake_case"
    }

    @Test
    fun `a correction ends strictly after the return, within twenty-four months, and one rule has one correction`() {
        reason(
            base.replace("correctionDue: { monthsAfterPeriod: 9, day: 30 }", "correctionDue: { monthsAfterPeriod: 4, day: 30 }"),
        ) shouldContain
            "the limit must be after the return's deadline"
        val oneDayLater =
            base.replace(
                "correctionDue: { monthsAfterPeriod: 9, day: 30 }",
                "correctionDue: { monthsAfterPeriod: 5, day: 1 }",
            )
        bg.taxfiller.engine.rules.DeadlineCalendar
            .correctionWindows(DeadlinePack.parse(oneDayLater))
            .single()
            .correctionLimit shouldBe LocalDate.parse("2032-05-01")
        reason(
            base.replace("correctionDue: { monthsAfterPeriod: 9, day: 30 }", "correctionDue: { monthsAfterPeriod: 25, day: 30 }"),
        ) shouldContain
            "monthsAfterPeriod must be 0 to 24"
        val twice = base + "\n  - returnRule: annual\n    correctionDue: { monthsAfterPeriod: 10, day: 30 }\n    legalRef: 'Art. 6'"
        reason(twice) shouldContain "two corrections with one key"
    }

    @Test
    fun `service keys have two to forty characters and obligations are listed once`() {
        reason(base.replace("serviceKey: tax_advance", "serviceKey: a")) shouldContain "is not a catalogue key"
        DeadlinePack.parse(base.replace("serviceKey: tax_advance", "serviceKey: ab")).obligations[1].serviceKey shouldBe "ab"
        val forty = "a" + "b".repeat(39)
        DeadlinePack.parse(base.replace("serviceKey: tax_advance", "serviceKey: $forty")).obligations[1].serviceKey shouldBe forty
        reason(base.replace("serviceKey: tax_advance", "serviceKey: ${forty}b")) shouldContain "is not a catalogue key"
        reason(base.replace("serviceKey: tax_advance", "serviceKey: vat_monthly")) shouldContain "two obligation services with one key"
        reason(base.replace("entityKinds: [person], deadlines: [advance]", "entityKinds: [], deadlines: [advance]")) shouldContain
            "entity kinds"
    }

    @Test
    fun `a deadline keeps verify true unless the file says otherwise, and keeps its fine`() {
        val pack = DeadlinePack.parse(base.replace("legalRef: 'Art. 3'", "legalRef: 'Art. 3'\n    verify: false"))
        pack.deadlines.map { it.verify } shouldContainExactly listOf(true, true, false)
        pack.deadlines.first().penalty shouldBe "late"
        pack.deadlines
            .last()
            .penalty
            .shouldBeNull()
    }

    @Test
    fun `two fines with one key are refused and a correction may end twenty-four months after the period`() {
        val twice = base.replace("penalties:\n", "penalties:\n  - { key: late, legalRef: 'Art. 9', max: '5.00', verify: true }\n")
        reason(twice) shouldContain "two penaltys with one key"
        val long = base.replace("correctionDue: { monthsAfterPeriod: 9, day: 30 }", "correctionDue: { monthsAfterPeriod: 24, day: 30 }")
        bg.taxfiller.engine.rules.DeadlineCalendar
            .correctionWindows(DeadlinePack.parse(long))
            .single()
            .correctionLimit shouldBe LocalDate.parse("2033-12-30")
    }

    @Test
    fun `a pack folder without the file has no deadlines, and loading it names the key`() {
        val key =
            bg.taxfiller.jurisdiction.JurisdictionKey
                .of("ZZ", 1999)
        DeadlinePack.exists(key) shouldBe false
        shouldThrow<IllegalArgumentException> { DeadlinePack.load(key) }.message shouldContain "no deadlines for"
    }
}

/** The deadlines of a year as the work service turns them into records, with the rule packs stood in for. */
class DeadlineServiceUnitTest {
    private val packs = mock(RulePacks::class.java)
    private val key = UnitFixtures.key2031
    private val service = DeadlineService(packs)

    init {
        `when`(packs.deadlines(key)).thenReturn(DeadlinePack.parse(DeadlineCalendarUnitTest.BASE))
        `when`(packs.header(key)).thenReturn(UnitFixtures.header())
        `when`(packs.checksum(key)).thenReturn("sum-1")
    }

    @Test
    fun `the response carries the pack's identity and every occurrence with the services and kinds that bring it`() {
        val r = service.deadlines(key)
        r.taxYear shouldBe 2031
        r.currency shouldBe "EUR"
        r.packVersion shouldBe "2031.0.1"
        r.packChecksum shouldBe "sum-1"
        r.nonWorkingDaysApplied shouldBe false
        r.deadlines shouldHaveSize 15
        val first = r.deadlines.first()
        first.ruleKey shouldBe "vat"
        first.period shouldBe "2031-01"
        first.due shouldBe LocalDate.parse("2031-02-14")
        first.legalRef shouldBe "Art. 1"
        first.penalty shouldBe "late"
        first.verify shouldBe true
        first.serviceKeys shouldContainExactly listOf("vat_monthly", "personal_return")
        first.entityKinds shouldContainExactly listOf("company", "sole_trader", "person")
        r.deadlines
            .last()
            .penalty
            .shouldBeNull()
        r.deadlines.last().ruleKey shouldBe "annual"
    }

    @Test
    fun `obligations, fines and corrections are copied over unchanged`() {
        val r = service.deadlines(key)
        r.obligations.map { it.serviceKey } shouldContainExactly listOf("vat_monthly", "tax_advance", "personal_return")
        r.obligations[1].entityKinds shouldContainExactly listOf("person")
        r.obligations[1].deadlines shouldContainExactly listOf("advance")
        val fine = r.penalties.single()
        fine.key shouldBe "late"
        fine.legalRef shouldBe "Art. 4"
        fine.min shouldBe BigDecimal("10.00")
        fine.max shouldBe BigDecimal("100.00")
        fine.repeatMax shouldBe BigDecimal("200.00")
        fine.convertedFrom.shouldBeNull()
        fine.interest.shouldBeNull()
        fine.verify shouldBe true
        val correction = r.corrections.single()
        correction.returnRule shouldBe "annual"
        correction.period shouldBe "2031"
        correction.filingDeadline shouldBe LocalDate.parse("2032-04-30")
        correction.correctionLimit shouldBe LocalDate.parse("2032-09-30")
        correction.legalRef shouldBe "Art. 5"
        correction.verify shouldBe true
    }

    @Test
    fun `a converted fine keeps its original currency and amounts`() {
        val yaml =
            DeadlineCalendarUnitTest.BASE.replace(
                "verify: true }",
                "verify: true, interest: 'law interest', convertedFrom: { currency: BGN, min: '19.56', max: '195.58', repeatMax: '391.16' } }",
            )
        `when`(packs.deadlines(key)).thenReturn(DeadlinePack.parse(yaml))
        val fine = service.deadlines(key).penalties.single()
        fine.interest shouldBe "law interest"
        val from = fine.convertedFrom!!
        from.currency shouldBe "BGN"
        from.min shouldBe BigDecimal("19.56")
        from.max shouldBe BigDecimal("195.58")
        from.repeatMax shouldBe BigDecimal("391.16")
    }
}
