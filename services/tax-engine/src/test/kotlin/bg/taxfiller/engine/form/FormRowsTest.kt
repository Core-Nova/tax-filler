package bg.taxfiller.engine.form

import bg.taxfiller.engine.model.CaseItem
import bg.taxfiller.engine.model.Computation
import bg.taxfiller.engine.model.FormRow
import bg.taxfiller.engine.rules.y2026.Cases
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** The 2026 form rows of worked cases: specific codes and values, Part III and the provisional appendix. */
class FormRowsTest {
    private val employeeWithRentAndChildren =
        Cases.input(
            Cases.answers(
                listOf("employed", "rent"),
                "E1" to "1",
                "S3" to "yes",
                "L1" to "no",
                "L2" to "no",
                "R1" to "1",
                "R2" to "individual",
                "R3" to "4000.00",
                "R4" to "none",
                "R5" to "yes",
                "R5A" to "50",
            ),
            listOf(Cases.employer("item-1", "24000.00", "2400.00")),
            mapOf("children.count" to "2"),
        )

    private val freelancer =
        Cases.input(
            Cases.answers(listOf("freelance"), "F1" to "civil", "F2" to listOf("companies"), "F3" to "no", "F4" to "withheld"),
            listOf(Cases.certificate("item-1", "20000.00", "1500.00", "contributions_withheld" to "1000.00")),
        )

    private val twoEmployers =
        Cases.input(
            Cases.answers(listOf("employed"), "E1" to "2"),
            listOf(Cases.employer("item-1", "12000.00", "1200.00"), Cases.employer("item-2", "6000.00", "450.00")),
        )

    private fun Computation.row(code: String): FormRow =
        formRows.firstOrNull { it.code == code } ?: error("no row $code in ${formRows.map { it.code }}")

    private fun Computation.value(code: String): String = row(code).value.toPlainString()

    @Test
    fun `employee with rent and two children fills Part IV and appendices 1 and 4`() {
        val c = Cases.compute(employeeWithRentAndChildren)
        c.value("app1.employer[1].taxable_income") shouldBe "24000.00"
        c.value("app1.employer[1].tax_withheld") shouldBe "2400.00"
        c.value("app4.income[1].gross") shouldBe "2000.00"
        c.value("app4.income[1].statutory_expenses") shouldBe "200.00"
        c.value("app4.income[1].taxable") shouldBe "1800.00"
        c.value("main.IV.total_base") shouldBe "25800.00"
        c.value("main.IV.relief.children") shouldBe "6135.50"
        c.value("main.IV.taxable_base") shouldBe "19664.50"
        c.value("main.IV.tax_due") shouldBe "1966.45"
        c.value("main.IV.tax_withheld") shouldBe "2400.00"
        c.value("main.IV.to_pay") shouldBe "0.00"
        c.value("main.IV.to_refund") shouldBe "433.55"
        c.value("app10.children.allowed") shouldBe "6135.50"
    }

    @Test
    fun `freelancer fills appendix 3 and only appendix 3`() {
        val c = Cases.compute(freelancer)
        c.value("app3.income[1].gross") shouldBe "20000.00"
        c.value("app3.income[1].statutory_expenses") shouldBe "5000.00"
        c.value("app3.income[1].contributions") shouldBe "1000.00"
        c.value("app3.income[1].taxable") shouldBe "14000.00"
        c.value("app3.income[1].tax_withheld") shouldBe "1500.00"
        c.value("app3.total.taxable") shouldBe "14000.00"
        c.value("main.IV.to_refund") shouldBe "100.00"
        c.formRows.map { it.code }.filter { it.startsWith("app1.employer[") || it.startsWith("app4.income[") } shouldBe emptyList()
        c.appendices shouldBe listOf("3")
    }

    @Test
    fun `two employers give two repeated rows and a total`() {
        val c = Cases.compute(twoEmployers)
        c.value("app1.employer[1].taxable_income") shouldBe "12000.00"
        c.value("app1.employer[2].taxable_income") shouldBe "6000.00"
        c.value("app1.employer[2].tax_withheld") shouldBe "450.00"
        c.value("app1.total.taxable_income") shouldBe "18000.00"
        c.value("app1.total.tax_withheld") shouldBe "1650.00"
        c.value("main.IV.to_pay") shouldBe "150.00"
        c.value("main.VI.discount") shouldBe "7.50"
        c.value("main.IV.to_pay_after_discount") shouldBe "142.50"
        c.value("main.IV.to_refund") shouldBe "0.00"
        c.formRows.map { it.code } shouldNotContain "app1.employer[3].taxable_income"
    }

    private val sales =
        Cases.input(
            Cases.answers(listOf("sale"), "P1" to listOf("securities", "realestate"), "P2" to "lt3", "P3" to "no"),
            listOf(
                CaseItem("l1", "broker_statement", "TYPED", mapOf("proceeds" to "20000.00", "cost" to "12000.00")),
                CaseItem(
                    "l2",
                    "broker_statement",
                    "TYPED",
                    mapOf("proceeds" to "3000.00", "cost" to "1000.00", "regulated_market" to "true"),
                ),
                CaseItem("d1", "notary_deed", "TYPED", mapOf("sale_price" to "100000.00", "acquisition_cost" to "90000.00")),
            ),
        )

    private val selfInsured =
        Cases.input(
            Cases.answers(
                listOf("freelance"),
                "F1" to "civil",
                "F2" to listOf("individuals"),
                "F3" to "yes",
                "F4" to "none",
                "F5" to "20000.00",
                "F6" to "800.00",
                "F7" to 12,
            ),
        )

    @Test
    fun `sales fill appendix 5 per transfer and in total`() {
        val c = Cases.compute(sales)
        // the property comes first, then the lots in the order of the items
        c.value("app5.transfer[1].proceeds") shouldBe "100000.00"
        c.value("app5.transfer[1].cost") shouldBe "90000.00"
        c.value("app5.transfer[1].gain") shouldBe "10000.00"
        c.value("app5.transfer[2].gain") shouldBe "8000.00"
        c.value("app5.transfer[2].exempt_gain") shouldBe "0.00"
        c.value("app5.transfer[3].exempt_gain") shouldBe "2000.00"
        c.value("app5.total.proceeds") shouldBe "123000.00"
        c.value("app5.total.exempt_gain") shouldBe "2000.00"
        // shares 8000 plus the property 10000 less 10%
        c.value("app5.total.taxable") shouldBe "17000.00"
        c.value("main.IV.total_base") shouldBe "17000.00"
        c.row("app5.transfer[2].proceeds").refs shouldBe listOf("item:l1")
        c.appendices shouldBe listOf("5")
    }

    @Test
    fun `the self-insured balance fills the equalisation rows of appendix 3`() {
        val c = Cases.compute(selfInsured)
        c.value("app3.equalisation.activity_income") shouldBe "15000.00"
        c.value("app3.equalisation.insurable_income") shouldBe "15000.00"
        c.value("app3.equalisation.pension_due") shouldBe "2970.00"
        c.value("app3.equalisation.health_due") shouldBe "1200.00"
        c.value("app3.equalisation.contributions_due") shouldBe "4170.00"
        c.value("app3.equalisation.advance_paid") shouldBe "2668.80"
        c.value("app3.equalisation.balance") shouldBe "1501.20"
        c.value("app3.income[1].contributions") shouldBe "4170.00"
        c.row("app3.equalisation.balance").refs shouldBe listOf("answer:F3", "answer:F6", "answer:F7", "income:inc-1")
    }

    @Test
    fun `the equalisation rows are zero for a person who is not self-insured`() {
        val c = Cases.compute(freelancer)
        c.value("app3.equalisation.balance") shouldBe "0.00"
        c.row("app3.equalisation.balance").refs shouldBe emptyList()
        c.value("app5.total.taxable") shouldBe "0.00"
    }

    @Test
    fun `Part III lists an appendix only when it has a non-zero row`() {
        Cases.compute(twoEmployers).appendices shouldBe listOf("1")
        Cases.compute(freelancer).appendices shouldBe listOf("3")
        Cases.compute(employeeWithRentAndChildren).appendices shouldBe listOf("1", "4", "10")
        Cases.compute(Cases.input(Cases.answers(listOf("none")))).appendices shouldBe emptyList()
    }

    @Test
    fun `the unconfirmed reliefs appendix goes to verify only when it is used`() {
        Cases.compute(employeeWithRentAndChildren).verify shouldContain "form.appendix.10"
        Cases.compute(twoEmployers).verify shouldNotContain "form.appendix.10"
        Cases.compute(freelancer).verify shouldNotContain "form.appendix.10"
    }

    @Test
    fun `rows carry the provenance of their source`() {
        val c = Cases.compute(twoEmployers)
        c.row("app1.employer[2].taxable_income").refs shouldBe listOf("item:item-2")
        c.row("app1.total.taxable_income").refs shouldBe listOf("item:item-1", "item:item-2")
        c.row("main.IV.tax_due").refs shouldBe listOf("income:inc-1", "income:inc-2")
        val relief = Cases.compute(employeeWithRentAndChildren)
        relief.row("main.IV.relief.children").refs shouldBe listOf("answer:S3", "answer:L1", "detail:children.count")
        relief.row("main.IV.relief.donations").refs shouldBe emptyList()
    }

    @Test
    fun `every row has both labels, two decimals and a unique code`() {
        val c = Cases.compute(employeeWithRentAndChildren)
        c.formRows.forEach {
            (it.label.bg.isNotBlank() && it.label.en.isNotBlank()) shouldBe true
            it.value.scale() shouldBe 2
        }
        c.formRows
            .map { it.code }
            .toSet()
            .size shouldBe c.formRows.size
    }

    @Test
    fun `a form amount rounds half up at the row`() {
        val yaml =
            """
            formVersion: t
            taxYear: 2026
            parts:
              - id: IV
                title: { bg: 'б', en: 'e' }
                rows:
                  - { code: main.IV.base, label: { bg: 'б', en: 'e' }, from: taxableBase }
                  - { code: main.IV.refund, label: { bg: 'б', en: 'e' }, from: tax.result, sign: to_refund }
            appendices: []
            """.trimIndent()
        val base = Cases.compute(twoEmployers)
        val odd = base.copy(taxableBase = BigDecimal("0.125"), tax = base.tax.copy(result = BigDecimal("-0.005")))
        val rows = FormBuilder(FormModel.parse(yaml)).build(odd).rows
        rows.map { it.value.toPlainString() } shouldBe listOf("0.13", "0.01")
    }
}
