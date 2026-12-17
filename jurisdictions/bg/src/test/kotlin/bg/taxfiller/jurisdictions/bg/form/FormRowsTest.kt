package bg.taxfiller.jurisdictions.bg.form

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.TestPacks
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.model.FormRow
import bg.taxfiller.jurisdictions.bg.y2026.Cases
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
    fun `income from other sources fills Appendix 6 per code, and the appendix is provisional (DX16)`() {
        val certificate =
            CaseDocumentItem(
                "c1",
                "sb_45_7",
                "TYPED",
                mapOf(
                    "payer_eik" to "565656565",
                    "income_601" to "5000.00",
                    "tax_withheld" to "500.00",
                ),
            )
        val entry = CaseDocumentItem("o1", "other_income", "TYPED", mapOf("income_code" to "603", "amount" to "1200.00"))
        val c =
            Cases.compute(
                Cases.input(
                    Cases.answers(listOf("other_sources"), "O1" to listOf("compensation"), "O2" to "both"),
                    listOf(certificate, entry),
                ),
            )
        c.value("app6.601.income") shouldBe "5000.00"
        c.value("app6.603.income") shouldBe "1200.00"
        c.value("app6.income[1].tax_withheld") shouldBe "500.00"
        c.value("app6.total.taxable") shouldBe "6200.00"
        c.value("app6.total.tax_withheld") shouldBe "500.00"
        c.appendices shouldContain "6"
        c.verify shouldContain "form.appendix.6"
        c.verify shouldContain "income.codes.other"
    }

    @Test
    fun `employee with rent and two children fills Part IV and appendices 1 and 4`() {
        val c = Cases.compute(employeeWithRentAndChildren)
        c.value("app1.employer[1].taxable_income") shouldBe "24000.00"
        c.value("app1.employer[1].tax_withheld") shouldBe "2400.00"
        c.value("app4.income[1].gross") shouldBe "2000.00"
        c.value("app4.income[1].statutory_expenses") shouldBe "200.00"
        c.value("app4.income[1].taxable") shouldBe "1800.00"
        c.value("main.IV.total_base") shouldBe "25800.00"
        c.value("main.IV.reliefs_total") shouldBe "6135.50"
        c.value("main.IV.taxable_base") shouldBe "19664.50"
        c.value("main.IV.tax_due") shouldBe "1966.45"
        c.value("main.IV.cashless_relief") shouldBe "0.00"
        c.value("main.IV.tax_withheld") shouldBe "2400.00"
        c.value("main.IV.tax_after_deductions") shouldBe "-433.55"
        c.value("main.IV.advance_paid") shouldBe "0.00"
        c.value("main.IV.to_pay") shouldBe "0.00"
        c.value("main.IV.discount") shouldBe "0.00"
        c.value("main.IV.to_pay_after_discount") shouldBe "0.00"
        // 433.55 overpaid is cut down to whole units
        c.value("main.IV.to_refund") shouldBe "433.00"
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
        c.value("main.IV.discount") shouldBe "7.50"
        // 150.00 - 7.50 = 142.50, cut down to whole units
        c.value("main.IV.to_pay_after_discount") shouldBe "142.00"
        c.value("main.IV.to_refund") shouldBe "0.00"
        c.formRows.map { it.code } shouldNotContain "app1.employer[3].taxable_income"
    }

    private val sales =
        Cases.input(
            Cases.answers(listOf("sale"), "P1" to listOf("securities", "realestate"), "P2" to "lt3", "P3" to "no"),
            listOf(
                CaseDocumentItem("l1", "broker_statement", "TYPED", mapOf("proceeds" to "20000.00", "cost" to "12000.00")),
                CaseDocumentItem(
                    "l2",
                    "broker_statement",
                    "TYPED",
                    mapOf("proceeds" to "3000.00", "cost" to "1000.00", "regulated_market" to "true"),
                ),
                CaseDocumentItem("d1", "notary_deed", "TYPED", mapOf("sale_price" to "100000.00", "acquisition_cost" to "90000.00")),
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

    private fun selfInsuredWith(advanceMonthly: String) =
        Cases.input(
            Cases.answers(
                listOf("freelance"),
                "F1" to "civil",
                "F2" to listOf("individuals"),
                "F3" to "yes",
                "F4" to "none",
                "F5" to "20000.00",
                "F6" to advanceMonthly,
                "F7" to 12,
            ),
        )

    @Test
    fun `appendix 3 rows 7 to 9 add up to the annual base the engine uses`() {
        val c = Cases.compute(selfInsured)
        c.value("app3.total.income_before_contributions") shouldBe "15000.00"
        // 4170.00 due: 2668.80 was paid in advance, 1501.20 is the final balance of form 2004
        c.value("app3.contributions.advance_or_withheld") shouldBe "2668.80"
        c.value("app3.contributions.final") shouldBe "1501.20"
        c.value("app3.total.taxable") shouldBe "10830.00"
        (
            BigDecimal(c.value("app3.total.income_before_contributions")) - BigDecimal(c.value("app3.contributions.advance_or_withheld")) -
                BigDecimal(c.value("app3.contributions.final"))
        ).toPlainString() shouldBe
            "10830.00"
        c.value("main.IV.total_base") shouldBe "10830.00"
        c.formRows.map { it.code }.filter { it.startsWith("app3.equalisation") } shouldBe emptyList()
    }

    @Test
    fun `an overpaid balance is not a negative final contribution`() {
        val c = Cases.compute(selfInsuredWith("2000.00"))
        c.equalisation!!.balance.signum() shouldBe -1
        c.value("app3.contributions.final") shouldBe "0.00"
        c.value("app3.contributions.advance_or_withheld") shouldBe "4170.00"
        c.value("app3.total.taxable") shouldBe "10830.00"
    }

    @Test
    fun `withheld contributions of a payer stay in row 8 of a person who is not self-insured`() {
        val c = Cases.compute(freelancer)
        c.value("app3.total.income_before_contributions") shouldBe "15000.00"
        c.value("app3.contributions.advance_or_withheld") shouldBe "1000.00"
        c.value("app3.contributions.final") shouldBe "0.00"
        c.value("app3.total.taxable") shouldBe "14000.00"
    }

    @Test
    fun `Part III lists form 2004 as row 14_1 for a self-insured person only`() {
        Cases.compute(selfInsured).attachments.map { it.id to it.partIIIRow } shouldBe listOf("2004" to "14.1")
        Cases.compute(freelancer).attachments shouldBe emptyList()
        Cases.compute(selfInsured).partI.selfInsured shouldBe true
        Cases.compute(freelancer).partI.selfInsured shouldBe false
    }

    @Test
    fun `Part III lists form 2005 for the children relief and 2006 for the disabled children relief`() {
        val kids = mapOf("S3" to "yes", "L1" to "no", "L2" to "no")
        val one = Cases.compute(Cases.employee("20000.00", "2000.00", kids, mapOf("children.count" to "1")))
        one.attachments.map { it.id to it.partIIIRow } shouldBe listOf("2005" to "15")
        val disabled =
            Cases.compute(
                Cases.employee(
                    "40000.00",
                    "4000.00",
                    mapOf("S3" to "yes", "L1" to "no", "L2" to "yes"),
                    mapOf(
                        "children.count" to "2",
                        "children.disabled_count" to "1",
                    ),
                ),
            )
        disabled.attachments.map { it.id to it.partIIIRow } shouldBe listOf("2005" to "15", "2006" to "16")
        Cases.compute(Cases.employee("20000.00", "2000.00")).attachments shouldBe emptyList()
    }

    @Test
    fun `a relief the employer used in part is still attached as form 2005, one used in full is not`() {
        val answers = Cases.answers(listOf("employed"), "E1" to "1", "S3" to "yes", "L1" to "no", "L2" to "no")
        val details = mapOf("children.count" to "1")
        // the employer applied 3000.00 of the 3067.75: the return recomputes the full relief, so form 2005 goes with it
        val part = Cases.employer("item-1", "18000.00", "1500.00", "main_employer" to "true", "relief_children" to "3000.00")
        Cases.compute(Cases.input(answers, listOf(part), details)).attachments.map { it.id } shouldBe listOf("2005")
        // used in full at the employer: ticked in Appendix 10, no declaration attached
        val full = Cases.employer("item-1", "18000.00", "1500.00", "main_employer" to "true", "relief_children" to "3067.75")
        Cases.compute(Cases.input(answers, listOf(full), details)).attachments shouldBe emptyList()
    }

    @Test
    fun `a public debt blocks the children relief and so form 2005`() {
        val kids = mapOf("S3" to "yes", "L1" to "no", "L2" to "no", "S4" to "yes")
        Cases.compute(Cases.employee("20000.00", "2000.00", kids, mapOf("children.count" to "1"))).attachments shouldBe emptyList()
    }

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
        // Table 1: the property 10000 less 10% = 9000
        c.value("app5.t1.sale[1].price") shouldBe "100000.00"
        c.value("app5.t1.sale[1].difference") shouldBe "10000.00"
        c.value("app5.t1.sale[1].expenses") shouldBe "1000.00"
        c.value("app5.t1.sale[1].received") shouldBe "0.00"
        c.value("app5.t1.sale[1].taxable") shouldBe "9000.00"
        c.value("app5.t1.total") shouldBe "9000.00"
        c.row("app5.t1.sale[1].taxable").refs shouldBe listOf("item:d1")
        // Table 2: only the taxed lot, code 508: gain 8000, less 10% = 7200; the exempt lot is in no row
        c.value("app5.t2.508.proceeds") shouldBe "20000.00"
        c.value("app5.t2.508.gains") shouldBe "8000.00"
        c.value("app5.t2.508.losses") shouldBe "0.00"
        c.value("app5.t2.5082.proceeds") shouldBe "0.00"
        c.value("app5.t2.total.gains") shouldBe "8000.00"
        c.value("app5.t2.net") shouldBe "8000.00"
        c.value("app5.t2.expenses") shouldBe "800.00"
        c.value("app5.t2.taxable") shouldBe "7200.00"
        c.row("app5.t2.508.gains").refs shouldBe listOf("item:l1")
        // Part II row 1: 9000 + 7200
        c.value("app5.total.taxable") shouldBe "16200.00"
        c.value("main.IV.total_base") shouldBe "16200.00"
        c.row("app5.transfer[2].proceeds").refs shouldBe listOf("item:l1")
        c.appendices shouldBe listOf("5")
    }

    @Test
    fun `the self-insured balance fills the rows of the statement form 2004`() {
        val c = Cases.compute(selfInsured)
        c.value("att2004.activity_income") shouldBe "15000.00"
        c.value("att2004.insurable_income") shouldBe "15000.00"
        c.value("att2004.pension_due") shouldBe "2970.00"
        c.value("att2004.health_due") shouldBe "1200.00"
        c.value("att2004.contributions_due") shouldBe "4170.00"
        c.value("att2004.advance_paid") shouldBe "2668.80"
        c.value("att2004.balance") shouldBe "1501.20"
        c.value("app3.income[1].contributions") shouldBe "4170.00"
        c.row("att2004.balance").refs shouldBe listOf("answer:F3", "answer:F6", "answer:F7", "income:inc-1")
    }

    @Test
    fun `the rows of form 2004 are zero for a person who is not self-insured`() {
        val c = Cases.compute(freelancer)
        c.value("att2004.balance") shouldBe "0.00"
        c.row("att2004.balance").refs shouldBe emptyList()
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
    fun `the reliefs appendix is confirmed and no longer goes to verify`() {
        Cases.compute(employeeWithRentAndChildren).verify shouldNotContain "form.appendix.10"
        Cases.compute(twoEmployers).verify shouldNotContain "form.appendix.10"
    }

    @Test
    fun `a provisional appendix goes to verify only when it is used`() {
        val yaml =
            """
            formVersion: t
            taxYear: 2026
            parts: []
            appendices:
              - id: '9'
                provisional: true
                title: { bg: 'б', en: 'e' }
                rows:
                  - { code: app9.base, label: { bg: 'б', en: 'e' }, from: totalBase }
            """.trimIndent()
        val builder = FormBuilder(FormModel.parse(yaml))
        val used = builder.build(Cases.compute(twoEmployers))
        used.appendices shouldBe listOf("9")
        used.verify shouldBe listOf("form.appendix.9")
        builder.build(Cases.compute(Cases.input(Cases.answers(listOf("none"))))).verify shouldBe emptyList()
    }

    @Test
    fun `rows carry the provenance of their source`() {
        val c = Cases.compute(twoEmployers)
        c.row("app1.employer[2].taxable_income").refs shouldBe listOf("item:item-2")
        c.row("app1.total.taxable_income").refs shouldBe listOf("item:item-1", "item:item-2")
        c.row("main.IV.tax_due").refs shouldBe listOf("income:inc-1", "income:inc-2")
        val relief = Cases.compute(employeeWithRentAndChildren)
        relief.row("app10.children.allowed").refs shouldBe listOf("answer:S3", "answer:L1", "detail:children.count")
        relief.row("app10.donations.allowed").refs shouldBe emptyList()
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

    private val withCashless =
        Cases.employee(
            "30000.00",
            "2970.00",
            mapOf("S3" to "yes", "L1" to "no", "L2" to "no", "L8" to "yes"),
            mapOf("children.count" to "1"),
        )

    @Test
    fun `row 2 is the reliefs of appendix 10 without the cashless relief, which is row 5`() {
        val c = Cases.compute(withCashless)
        // children 3067.75 take the base to 26932.25; tax 2693.23; cashless 1% = 26.93
        c.value("main.IV.total_base") shouldBe "30000.00"
        c.value("main.IV.reliefs_total") shouldBe "3067.75"
        c.value("app10.total.allowed") shouldBe "3067.75"
        c.value("main.IV.taxable_base") shouldBe "26932.25"
        c.value("main.IV.cashless_relief") shouldBe "26.93"
        c.value("app10.cashless.credit") shouldBe "26.93"
        c.value("main.IV.tax_after_deductions") shouldBe "-303.70"
        c.value("main.IV.to_refund") shouldBe "303.00"
        c.appendices shouldContain "10"
    }

    @Test
    fun `the cashless relief alone fills Part X of appendix 10 but not the total of the reliefs`() {
        val c = Cases.compute(Cases.employee("30000.00", "2970.00", mapOf("L8" to "yes")))
        c.value("main.IV.reliefs_total") shouldBe "0.00"
        c.value("app10.total.allowed") shouldBe "0.00"
        c.value("app10.cashless.credit") shouldBe "30.00"
        c.appendices shouldBe listOf("1", "10")
        Cases.compute(Cases.employee("30000.00", "2970.00")).appendices shouldBe listOf("1")
    }

    @Test
    fun `the relief the employer applied is shown per type and is in the total of the reliefs once`() {
        val item = Cases.employer("item-1", "18000.00", "1500.00", "main_employer" to "true", "relief_children" to "3000.00")
        val answers = Cases.answers(listOf("employed"), "E1" to "1", "S3" to "yes", "L1" to "no", "L2" to "no")
        val c = Cases.compute(Cases.input(answers, listOf(item), mapOf("children.count" to "1")))
        c.value("app10.children.employer") shouldBe "3000.00"
        c.value("app10.children.allowed") shouldBe "3067.75"
        c.value("main.IV.reliefs_total") shouldBe "3067.75"
        c.value("main.IV.taxable_base") shouldBe "14932.25"
    }

    @Test
    fun `appendix 1 shows column 5 before contributions and the base after them`() {
        val item = Cases.employer("item-1", "20000.00", "1700.00", "contributions_withheld" to "2756.00")
        val c = Cases.compute(Cases.input(Cases.answers(listOf("employed"), "E1" to "1"), listOf(item)))
        c.value("app1.employer[1].taxable_income") shouldBe "20000.00"
        c.value("app1.employer[1].contributions") shouldBe "2756.00"
        c.value("app1.employer[1].base") shouldBe "17244.00"
        c.value("app1.total.base") shouldBe "17244.00"
        c.value("main.IV.total_base") shouldBe "17244.00"
    }

    @Test
    fun `row 6 holds what payers withheld and row 8 only the advance tax the person paid`() {
        val rent = listOf("R1" to "1", "R2" to "individual", "R3" to "6000.00", "R4" to "all", "R4A" to "405.00", "R5" to "no")
        val c = Cases.compute(Cases.input(Cases.answers(listOf("rent"), *rent.toTypedArray())))
        c.value("main.IV.tax_withheld") shouldBe "0.00"
        c.value("main.IV.advance_paid") shouldBe "405.00"
        c.value("main.IV.tax_after_deductions") shouldBe "540.00"
        c.value("main.IV.to_pay") shouldBe "135.00"
        val answers = Cases.answers(listOf("employed", "rent"), "E1" to "1", *rent.toTypedArray())
        val both = Cases.compute(Cases.input(answers, listOf(Cases.employer("e1", "20000.00", "1500.00"))))
        both.value("main.IV.tax_withheld") shouldBe "1500.00"
        both.value("main.IV.advance_paid") shouldBe "405.00"
    }

    @Test
    fun `rows 11 and 12 are cut down to whole units and the cents stay in the computation`() {
        val c = Cases.compute(Cases.employee("18000.50", "1000.00"))
        // tax 1800.05, to pay 800.05, discount 5% = 40.00, row 11 = 760.05 cut down
        c.value("main.IV.to_pay") shouldBe "800.05"
        c.value("main.IV.discount") shouldBe "40.00"
        c.value("main.IV.to_pay_after_discount") shouldBe "760.00"
        c.tax.discount.toPayAfter
            .toPlainString() shouldBe "760.05"
        c.tax.result.toPlainString() shouldBe "800.05"
        val refund = Cases.compute(Cases.employee("18000.00", "2106.77"))
        refund.tax.result.toPlainString() shouldBe "-306.77"
        refund.value("main.IV.to_refund") shouldBe "306.00"
        refund.value("main.IV.to_pay") shouldBe "0.00"
    }

    private fun rowsWith(
        toPayAfter: String,
        result: String,
    ): Map<String, String> {
        val base = Cases.compute(twoEmployers)
        val tax = base.tax.copy(result = BigDecimal(result), discount = base.tax.discount.copy(toPayAfter = BigDecimal(toPayAfter)))
        return FormBuilder(FormModel.load(TestPacks.file(FormModel.FILE), 2026))
            .build(base.copy(tax = tax))
            .rows
            .associate { it.code to it.value.toPlainString() }
    }

    @Test
    fun `the form examples 1000_31 and 1000_95 give 1000, a value below one unit gives 0`() {
        rowsWith("1000.31", "1000.31")["main.IV.to_pay_after_discount"] shouldBe "1000.00"
        rowsWith("1000.95", "1000.95")["main.IV.to_pay_after_discount"] shouldBe "1000.00"
        rowsWith("0.99", "0.99")["main.IV.to_pay_after_discount"] shouldBe "0.00"
        // the amount to pay (row 9) keeps its cents
        rowsWith("1000.95", "1000.95")["main.IV.to_pay"] shouldBe "1000.95"
    }

    @Test
    fun `the refund side is a positive overpaid amount cut down`() {
        rowsWith("0.00", "-1000.31")["main.IV.to_refund"] shouldBe "1000.00"
        rowsWith("0.00", "-1000.95")["main.IV.to_refund"] shouldBe "1000.00"
        rowsWith("0.00", "-0.99")["main.IV.to_refund"] shouldBe "0.00"
        rowsWith("0.00", "-1000.95")["main.IV.to_pay"] shouldBe "0.00"
        rowsWith("0.00", "1000.95")["main.IV.to_refund"] shouldBe "0.00"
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
