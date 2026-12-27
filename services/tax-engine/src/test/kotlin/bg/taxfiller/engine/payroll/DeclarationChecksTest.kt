package bg.taxfiller.engine.payroll

import bg.taxfiller.engine.model.Declaration6Column
import bg.taxfiller.engine.model.PayrollAbsence
import bg.taxfiller.engine.model.PayrollAveraging
import bg.taxfiller.engine.model.PayrollDeclarationsInput
import bg.taxfiller.engine.model.PayrollEntry
import bg.taxfiller.engine.model.PayrollPaymentOrder
import bg.taxfiller.engine.model.PayrollRegister
import bg.taxfiller.engine.model.PayrollSheetTotals
import bg.taxfiller.engine.payroll.PayrollFixtures.declarations
import bg.taxfiller.engine.payroll.PayrollFixtures.declare
import bg.taxfiller.engine.payroll.PayrollFixtures.entry
import bg.taxfiller.engine.payroll.PayrollFixtures.month
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

/** TX11: each check of declarations 1 and 6 with a declaration that breaks it. */
class DeclarationChecksTest {
    private fun sum(text: String) = BigDecimal(text)

    private val row = declare(declarations(entry())).declaration1.single().fields

    /** The blocking findings and warnings of [input], without the note about the month of the tax. */
    private fun codes(input: PayrollDeclarationsInput): List<String> =
        declare(input)
            .findings
            .map { "${it.code} ${it.field}" }
            .filterNot { it.startsWith("tax.") }
            .distinct()

    /** The findings on the row alone when [changes] are made to the good one; null takes a field away. */
    private fun changed(
        vararg changes: Pair<String, String?>,
        source: PayrollEntry = entry(),
    ): List<String> {
        val fields = changes.fold(row) { fields, (key, value) -> if (value == null) fields - key else fields + (key to value) }
        return codes(declarations(source.copy(row = fields))).filter { it.startsWith("D1") }
    }

    @Test
    fun `the good row has no finding`() {
        changed() shouldBe emptyList()
    }

    @Test
    fun `D1-01 to D1-05 who, when and which codes`() {
        changed("6" to null) shouldBe listOf("D1-01 6")
        changed("21" to "1590,00") shouldContainAll listOf("D1-01 21")
        changed("99" to "1") shouldBe listOf("D1-01 99")
        changed("4" to "000000019") shouldBe listOf("D1-01 4")
        changed("5.1" to "2") shouldBe listOf("D1-01 5.1")
        changed("5" to "0000000002") shouldBe listOf("D1-01 5.1")
        changed("2" to "10") shouldBe listOf("D1-01 2")
        changed("12" to "07") shouldContainAll listOf("D1-02 12")
        changed("12.2" to null) shouldBe listOf("D1-03 12.2")
        changed("12.3" to "87") shouldBe listOf("D1-03 12.3")
        changed("12.3" to "99") shouldBe emptyList()
        changed("13-months" to "03", "13-order" to "01") shouldBe listOf("D1-04 13-months")
        changed("12" to "16") shouldBe listOf("D1-04 13-months")
        changed("12" to "16", "13-months" to "03", "13-order" to "04") shouldBe listOf("D1-04 13-months")
        changed("12" to "16", "13-months" to "03", "13-order" to "03") shouldBe emptyList()
        changed("14" to "31") shouldBe listOf("D1-05 14")
        changed("14" to "20", "15" to "10") shouldBe listOf("D1-05 14")
    }

    @Test
    fun `D1-06 to D1-10 days, hours and insurable income`() {
        changed("16-days" to "20") shouldBe listOf("D1-06 16-days")
        changed("16-days" to "22", "16.1" to "22") shouldBe listOf("D1-06 16-days")
        changed("16-agreed" to "9") shouldBe listOf("D1-07 16-agreed")
        changed("16.8" to "169") shouldBe listOf("D1-08 16.7")
        changed("16-days" to "0", "16.1" to null) shouldBe listOf("D1-09 21")
        changed("21" to "2300.01", "31a" to "127.32") shouldContainAll listOf("D1-10 21")
        changed("21" to "825.99") shouldContainAll listOf("D1-10 21")
    }

    @Test
    fun `D1-11 and D1-12 health insurance without pay`() {
        val absent = { kind: String -> entry(payroll = month.copy(absences = listOf(PayrollAbsence(kind, 5)))) }
        listOf("SICK_BENEFIT" to "D1-11 17", "PARENTAL_UNPAID" to "D1-11 27", "UNPAID_REQUESTED" to "D1-12 27").forEach { (kind, code) ->
            val good = declare(declarations(absent(kind))).declaration1.single().fields
            withClue(kind) {
                codes(declarations(absent(kind).copy(row = good))) shouldBe emptyList()
                codes(declarations(absent(kind).copy(row = good - setOf("17", "18", "27", "28")))) shouldContainAll listOf(code)
            }
        }
    }

    @Test
    fun `D1-13 to D1-17 rates, tax and net`() {
        changed("22.2" to "0.5") shouldBe listOf("D1-13 22.2")
        changed("22-insurer" to "10.920") shouldContainAll listOf("D1-01 22-insurer")
        changed("23" to "4.3") shouldBe listOf("D1-14 23")
        changed("26-insurer" to null) shouldBe listOf("D1-14 26-insurer")
        changed("30" to "0") shouldBe listOf("D1-15 30")
        changed("31a" to "137.10") shouldBe listOf("D1-16 31a")
        changed("34" to "1233.80") shouldBe listOf("D1-17 34")
    }

    @Test
    fun `D1-18 contracts and declarations match one to one`() {
        val input = declarations(entry())
        codes(input.copy(activeContracts = listOf("a"))) shouldBe emptyList()
        declare(input.copy(activeContracts = listOf("a", "b"))).findings.filter { it.code == "D1-18" }.map { it.ref } shouldBe listOf("b")
        declare(input.copy(activeContracts = emptyList())).findings.filter { it.code == "D1-18" }.map { it.ref } shouldBe listOf("a")
    }

    @Test
    fun `D1-19 corrections keep who and when, deletions hold nothing else`() {
        val correct = entry().copy(correction = "К", accepted = row)
        codes(declarations(correct)) shouldBe emptyList()
        codes(declarations(correct.copy(accepted = row + ("12" to "04")))) shouldBe listOf("D1-19 12")
        val delete = declare(declarations(entry().copy(correction = "З", accepted = row)))
        delete.declaration1
            .single()
            .fields.keys shouldBe setOf("1", "2", "3", "4", "5", "5.1", "6", "7", "12")
        delete.findings shouldBe emptyList()
        delete.declaration6 shouldBe emptyList()
        changed("1" to "З").first() shouldBe "D1-19 12.1"
    }

    @Test
    fun `D1-20 the employment register agrees`() {
        val register = PayrollRegister(startedOn = LocalDate.of(2026, 11, 2))
        codes(declarations(entry().copy(register = register))) shouldBe listOf("D1-20 14")
        codes(declarations(entry().copy(register = PayrollRegister(LocalDate.of(2020, 1, 6))))) shouldBe emptyList()
    }

    @Test
    fun `P13 the totals of the sheet, and the findings of a person carry the reference`() {
        val sheet = PayrollSheetTotals(sum("3180.00"), sum("438.20"), sum("274.18"), sum("2467.62"), sum("601.66"))
        val two = declarations(entry(), entry("b"))
        codes(two.copy(sheet = sheet)) shouldBe emptyList()
        codes(two.copy(sheet = sheet.copy(net = sum("2467.61")))) shouldBe listOf("P13 null")
        val short = declare(declarations(entry(payroll = month.copy(daysWorked = 20))))
        short.findings.first { it.code == "P02" }.ref shouldBe "a"
    }

    private val columns = declare(declarations(entry())).declaration6

    private fun with(changed: List<Declaration6Column>): List<String> = codes(declarations(entry()).copy(declaration6 = changed))

    @Test
    fun `D6-01 to D6-08 sums, kinds and dates`() {
        val (pay, tax) = columns
        with(columns) shouldBe emptyList()
        with(listOf(pay.copy(amounts = pay.amounts + ("10" to sum("313.24"))), tax)) shouldBe listOf("D6-01 10")
        with(listOf(pay.copy(amounts = pay.amounts + ("13" to sum("1.00"))), tax)) shouldBe listOf("D6-02 13")
        with(listOf(pay.copy(paymentKind = "4"), tax)) shouldBe listOf("D6-05 10", "D6-05 12", "D6-05 14")
        with(listOf(pay.copy(amounts = pay.amounts + ("16" to sum("1.00"))), tax)) shouldBe listOf("D6-05 16")
        with(listOf(pay, tax.copy(amounts = mapOf("16" to sum("137.00"))))) shouldBe listOf("D6-06 16")
        with(listOf(pay, tax.copy(date = LocalDate.of(2026, 11, 29)))) shouldContainAll listOf("D6-07 18")
        val annual = Declaration6Column("9", "2026-11", mapOf("16" to sum("5.00"), "14" to sum("1.00")), LocalDate.of(2026, 12, 20))
        with(columns + annual) shouldBe listOf("D6-08 14", "D6-08 9")
    }

    @Test
    fun `D6-09 and D6-10 a correction only lowers, and in time`() {
        val (pay, tax) = columns
        val higher = pay.amounts + ("10" to sum("400.00"))
        with(listOf(pay.copy(correction = "К", accepted = higher), tax)) shouldBe emptyList()
        with(listOf(pay.copy(correction = "К", accepted = pay.amounts), tax)) shouldBe listOf("D6-09 7")
        with(listOf(pay.copy(accepted = higher), tax)) shouldBe listOf("D6-09 7")
        val filed = declarations(entry()).copy(declaration6 = listOf(pay.copy(correction = "К", accepted = higher), tax))
        // November is filed in December, so the last day is the end of February
        codes(filed.copy(filedOn = LocalDate.of(2027, 2, 28))) shouldBe emptyList()
        codes(filed.copy(filedOn = LocalDate.of(2027, 3, 1))) shouldBe listOf("D6-10 7")
    }

    @Test
    fun `D6-11 payment orders by account with the identifier of the client`() {
        val orders = declare(declarations(entry())).accounts.map { PayrollPaymentOrder(it.account, it.amount, PayrollFixtures.EMPLOYER) }
        codes(declarations(entry()).copy(paymentOrders = orders)) shouldBe emptyList()
        codes(declarations(entry()).copy(paymentOrders = orders.drop(1))) shouldBe listOf("D6-11 null")
        codes(declarations(entry()).copy(paymentOrders = orders.map { it.copy(identifier = "000000025") })) shouldBe listOf("D6-11 null")
    }

    @Test
    fun `averaged working time is written with its period`() {
        val averaged = month.copy(contract = month.contract.copy(insuredKind = "16"))
        val computed = declare(declarations(entry(payroll = averaged).copy(averaging = PayrollAveraging(3, 2), overtimeHours = 4)))
        val fields = computed.declaration1.single().fields
        listOf("13-months", "13-order", "16.7", "16.8").map { fields[it] } shouldBe listOf("03", "02", "172", "4")
        computed.blocked shouldBe false
    }
}
