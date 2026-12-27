package bg.taxfiller.accounting.payroll

import bg.taxfiller.accounting.mapper.payroll.Masks
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.payroll.ContractTerms
import bg.taxfiller.accounting.model.payroll.DayRange
import bg.taxfiller.accounting.model.payroll.EmploymentContract
import bg.taxfiller.accounting.model.payroll.PayrollAbsence
import bg.taxfiller.accounting.model.payroll.PayrollPerson
import bg.taxfiller.accounting.model.payroll.RunFigures
import bg.taxfiller.accounting.model.payroll.RunInput
import bg.taxfiller.accounting.model.profile.PayrollFacts
import bg.taxfiller.accounting.service.payroll.PayrollRules
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.property.Arb
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.long
import io.kotest.property.arbitrary.stringPattern
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID

/** Dated terms, days and the shape of what is typed, without a database. */
class PayrollRulesTest {
    private val start = LocalDate.of(2026, 1, 1)
    private val june = YearMonth.of(2026, 6)

    private fun terms(
        from: LocalDate,
        basicPay: String = "1000.00",
    ) = ContractTerms(from = from, basicPay = BigDecimal(basicPay), insuredKind = "01")

    private fun contract(
        terms: List<ContractTerms>,
        endedOn: LocalDate? = null,
    ) = EmploymentContract(UUID.randomUUID(), number = "1", startedOn = start, endedOn = endedOn, terms = terms)

    private val person = PayrollPerson(firstName = " Примерна ", lastName = "Личност", birthGroup = "AFTER_1959")

    @Test
    fun `however often the terms change, every day of a month has exactly one`() =
        runBlocking<Unit> {
            checkAll(Arb.list(Arb.int(1..400), 0..12), Arb.int(0..400)) { changes, end ->
                val days = (listOf(0) + changes).distinct().map { start.plusDays(it.toLong()) }
                val contract = contract(days.shuffled().map(::terms), endedOn = start.plusDays(end.toLong()))
                val covered = contract.termsIn(june).flatMap { it.days.days() }
                covered shouldBe contract.daysIn(june)?.days().orEmpty()
                contract.termsIn(june).forEach { part -> part.terms.from shouldBe days.filter { !it.isAfter(part.days.from) }.max() }
            }
        }

    @Test
    fun `a contract says nothing of a month it is not in force in, and the same of one an amendment does not touch`() {
        val before = contract(listOf(terms(start)))
        before.about(YearMonth.of(2025, 12)) shouldBe null
        contract(listOf(terms(start)), endedOn = LocalDate.of(2026, 5, 31)).about(june) shouldBe null
        val raised = before.copy(terms = before.terms + terms(LocalDate.of(2026, 6, 15), "1200.00"))
        raised.about(YearMonth.of(2026, 5)) shouldBe before.about(YearMonth.of(2026, 5))
        (raised.about(june) == before.about(june)) shouldBe false
    }

    @Test
    fun `common days are in both ranges`() =
        runBlocking<Unit> {
            val days = Arb.int(0..60)
            checkAll(days, days, days, days) { a, b, c, d ->
                val one = DayRange(start.plusDays(minOf(a, b).toLong()), start.plusDays(maxOf(a, b).toLong()))
                val other = DayRange(start.plusDays(minOf(c, d).toLong()), start.plusDays(maxOf(c, d).toLong()))
                one.common(other)?.days().orEmpty() shouldBe one.days().filter { it in other.days() }
            }
        }

    @Test
    fun `an amount is stored as typed or refused, never rounded and never negative`() =
        runBlocking<Unit> {
            checkAll(Arb.long(0L..99_999_999_999_999), Arb.int(1..9)) { cents, digit ->
                val amount = BigDecimal.valueOf(cents, 2)
                val stored = PayrollRules.input(RunInput(garnishmentLimit = amount.stripTrailingZeros()))
                stored.garnishmentLimit shouldBe amount
                val finer = amount.add(BigDecimal.valueOf(digit.toLong(), 3))
                shouldThrow<ValidationFailedException> { PayrollRules.input(RunInput(garnishmentLimit = finer)) }
                val negative = BigDecimal.valueOf(-digit.toLong(), 2)
                shouldThrow<ValidationFailedException> { PayrollRules.input(RunInput(insurableElsewhere = negative)) }
            }
        }

    @Test
    fun `a name is trimmed and an identifier has its kind and ten digits`() {
        PayrollRules.person(person).firstName shouldBe "Примерна"
        shouldThrow<ValidationFailedException> { PayrollRules.person(person.copy(identifier = "0000000001")) }
        shouldThrow<ValidationFailedException> { PayrollRules.person(person.copy(identifier = "1", identifierKind = "revenue_number")) }
        shouldThrow<ValidationFailedException> { PayrollRules.person(person.copy(birthGroup = "1970")) }
        person.toString() shouldBe "PayrollPerson"
    }

    @Test
    fun `terms cover the first day, and an absence and a payment of tax stay in their order`() {
        shouldThrow<ValidationFailedException> { PayrollRules.contract(contract(listOf(terms(start.plusDays(1))))) }
        shouldThrow<ValidationFailedException> { PayrollRules.contract(contract(listOf(terms(start), terms(start)))) }
        shouldThrow<ValidationFailedException> { PayrollRules.contract(contract(emptyList())) }
        val absence = PayrollAbsence(UUID.randomUUID(), "PAID_LEAVE", from = start, to = start.minusDays(1))
        shouldThrow<ValidationFailedException> { PayrollRules.absence(absence) }
        shouldThrow<ValidationFailedException> { PayrollRules.figures(RunFigures(paidIn = june.minusMonths(1)), june) }
        shouldThrow<ValidationFailedException> { PayrollRules.input(RunInput(averagingMonths = 3, averagingOrder = 4)) }
    }

    @Test
    fun `service counts full years on the first day of the month`() {
        PayrollRules.fullYears(null, june) shouldBe null
        PayrollRules.fullYears(LocalDate.of(2023, 6, 1), june) shouldBe 3
        PayrollRules.fullYears(LocalDate.of(2023, 6, 2), june) shouldBe 2
        PayrollRules.fullYears(LocalDate.of(2027, 1, 1), june) shouldBe 0
    }

    @Test
    fun `a mask shows the last four characters and keeps the length`() =
        runBlocking<Unit> {
            checkAll(Arb.stringPattern("[0-9]{5,13}")) { number ->
                val masked = Masks.identifier(number)
                masked.length shouldBe number.length
                masked shouldBe "*".repeat(number.length - 4) + number.takeLast(4)
            }
        }

    private fun facts(code: String?) = PayrollFacts(hasEmployees = true, activityCode = code, from = start)

    @Test
    fun `the accident fund's rate goes by the first two digits of the main activity`() {
        facts("62.01").accidentActivity() shouldBe "62"
        facts("1.11").accidentActivity() shouldBe "01"
        facts("6201").accidentActivity() shouldBe "62"
        facts(null).accidentActivity() shouldBe null
    }
}
