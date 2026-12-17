package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.model.IncomeCategory
import bg.taxfiller.jurisdictions.bg.y2026.Cases.annual
import bg.taxfiller.jurisdictions.bg.y2026.Cases.answers
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employer
import bg.taxfiller.jurisdictions.bg.y2026.Cases.input
import bg.taxfiller.jurisdictions.bg.y2026.Cases.issue
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** A row of the NRA statement (one payer, one code), as typed by the person. */
private fun nra(
    id: String,
    eik: String,
    code: String,
    amount: String,
    vararg more: Pair<String, String>,
) = CaseDocumentItem(id, "nra_income_statement", "TYPED", mapOf("payer_eik" to eik, "income_code" to code, "amount" to amount) + more)

private fun own(
    id: String,
    code: String,
    gross: String,
    vararg more: Pair<String, String>,
) = CaseDocumentItem(id, "own_business_income", "TYPED", mapOf("income_code" to code, "gross_amount" to gross) + more)

private fun other(
    id: String,
    code: String,
    amount: String,
    vararg more: Pair<String, String>,
) = CaseDocumentItem(id, "other_income", "TYPED", mapOf("income_code" to code, "amount" to amount) + more)

private fun employee(vararg extra: Pair<String, Any?>) = answers(listOf("employed"), "E1" to "1", *extra)

private fun freelancer(vararg extra: Pair<String, Any?>) =
    answers(listOf("freelance"), "F1" to listOf("civil"), "F2" to listOf("companies"), "F3" to "no", "F4" to "withheld", *extra)

/** DX15 (the NRA statement as a source) and DX16 (multi-kind freelance, typed business income, чл. 35, employer checks). */
class NraAndOtherSourcesTest {
    @Test
    fun `an NRA row with the amount of a certificate of the same payer and code is not counted again`() {
        val c =
            compute(
                input(
                    employee(),
                    listOf(employer("e1", "10000.00", "1000.00", "employer_eik" to "111111111"), nra("n1", "111111111", "101", "10000.40")),
                ),
            )
        c.incomes.map { it.refs } shouldContainExactly listOf(listOf("item:e1"))
        c.issue("nra_row_duplicates_document")!!.refs shouldBe listOf("item:n1", "item:e1")
    }

    @Test
    fun `differing amounts warn with both items, the payer's document wins and nothing is summed`() {
        val c =
            compute(
                input(
                    employee(),
                    listOf(employer("e1", "10000.00", "1000.00", "employer_eik" to "111111111"), nra("n1", "111111111", "101", "12000.00")),
                ),
            )
        c.incomes
            .single()
            .gross
            .toPlainString() shouldBe "10000.00"
        c.issue("nra_row_amount_differs")!!.refs shouldBe listOf("item:n1", "item:e1")
        c.codes() shouldNotContain "nra_row_duplicates_document"
    }

    @Test
    fun `an employer known only from the NRA is the fallback, with the reliefs it applied`() {
        val row =
            nra(
                "n1",
                "222222222",
                "101",
                "18000.00",
                "contributions" to "2480.40",
                "tax_withheld" to "1147.96",
                "main_employer" to "true",
                "relief_working_capacity" to "4049.43",
            )
        val c = compute(input(employee("E4" to "yes", "E5" to "yes"), listOf(row)))
        val income = c.incomes.single()
        income.category shouldBe IncomeCategory.EMPLOYMENT
        income.taxable.toPlainString() shouldBe "15519.60"
        income.taxWithheld.toPlainString() shouldBe "1147.96"
        val relief = c.reliefs.single()
        relief.key shouldBe "working_capacity"
        relief.alreadyApplied.toPlainString() shouldBe "4049.43"
        relief.refs shouldBe listOf("item:n1")
        // the certificate is not missing: the NRA row stands in for it
        c.codes() shouldNotContain "employment_income_missing"
        c.codes() shouldNotContain "main_employer_not_marked"
        c.codes() shouldNotContain "employer_reliefs_missing"
    }

    @Test
    fun `a second row of the same payer and code is counted once`() {
        val c = compute(input(employee(), listOf(nra("n1", "222222222", "101", "5000.00"), nra("n2", "222222222", "101", "5000.00"))))
        c.incomes.map { it.refs } shouldContainExactly listOf(listOf("item:n1"))
        c.issue("nra_row_repeated")!!.refs shouldBe listOf("item:n1", "item:n2")
    }

    @Test
    fun `an entry typed before DX15 with a total only is kept and not computed`() {
        val old =
            CaseDocumentItem(
                "n1",
                "nra_income_statement",
                "TYPED",
                mapOf(
                    "payer_name" to "A",
                    "total_income" to "900.00",
                    "tax_withheld" to "90.00",
                ),
            )
        val c = compute(input(employee(), listOf(employer("e1", "1000.00", "100.00"), old)))
        c.incomes.map { it.refs } shouldContainExactly listOf(listOf("item:e1"))
        c.issue("nra_row_incomplete")!!.refs shouldBe listOf("item:n1")
    }

    @Test
    fun `business and rent rows take the rate of their code, a column of the payer's certificate covers its group`() {
        val certificate = annual("a1", "income_306_307" to "8000.00", "tax_306_307" to "600.00")
        val rows =
            listOf(
                // same payer as the certificate (000000000), code 307 is in its column: covered
                nra("n1", "000000000", "307", "8000.00"),
                nra("n2", "333333333", "304", "1000.00", "tax_withheld" to "60.00"),
                nra("n3", "444444444", "401", "2000.00", "tax_withheld" to "180.00"),
            )
        val c =
            compute(
                input(
                    answers(
                        listOf("freelance", "rent"),
                        "F1" to listOf("civil"),
                        "F2" to listOf("companies"),
                        "F3" to "no",
                        "F4" to "withheld",
                        "R2" to "company",
                        "R5" to "no",
                    ),
                    listOf(certificate) + rows,
                ),
            )
        c.incomes.map { it.code } shouldContainExactly listOf("307", "304", "401")
        c.incomes.map { it.category } shouldContainExactly listOf(IncomeCategory.FREELANCE, IncomeCategory.FREELANCE, IncomeCategory.RENT)
        c.incomes.map { it.statutoryExpenses.toPlainString() } shouldContainExactly listOf("2000.00", "400.00", "200.00")
        c.issue("nra_row_duplicates_document")!!.refs shouldBe listOf("item:n1", "item:a1")
        c.codes() shouldNotContain "company_income_missing"
    }

    @Test
    fun `a row of a kind the answers do not include is not used`() {
        val c = compute(input(employee(), listOf(nra("n1", "333333333", "307", "1000.00"))))
        c.incomes.shouldBeEmpty()
        c.issue("income_item_unused")!!.refs shouldBe listOf("item:n1")
    }

    @Test
    fun `the employment answers catch a main-employer box or relief rows that were not typed`() {
        val plain = employer("e1", "10000.00", "1000.00")
        compute(input(employee("E4" to "yes", "E5" to "yes"), listOf(plain))).codes() shouldContain "main_employer_not_marked"
        compute(input(employee("E4" to "yes", "E5" to "yes"), listOf(plain))).codes() shouldContain "employer_reliefs_missing"
        val marked = employer("e1", "10000.00", "1000.00", "main_employer" to "true")
        compute(input(employee("E4" to "no", "E5" to "no"), listOf(marked))).issue("main_employer_answer_conflict")!!.refs shouldBe
            listOf("answer:E4", "item:e1")
        compute(input(employee("E4" to "yes", "E5" to "no"), listOf(marked))).issues.shouldBeEmpty()
    }

    @Test
    fun `F1 stored as one option still gives its code`() {
        val c =
            compute(
                input(
                    answers(
                        listOf("freelance"),
                        "F1" to "lawyer",
                        "F2" to listOf("individuals"),
                        "F3" to "no",
                        "F4" to "none",
                        "F5" to "1000.00",
                    ),
                ),
            )
        c.incomes.single().code shouldBe "3061"
    }

    @Test
    fun `several kinds with one typed total and no entries per kind is an error, not a guess`() {
        val a = freelancer("F1" to listOf("civil", "royalties"), "F2" to listOf("individuals"), "F5" to "3000.00")
        val c = compute(input(a))
        c.incomes.shouldBeEmpty()
        c.issue("income_kinds_need_split")!!.refs shouldBe listOf("answer:F5", "answer:F1")
    }

    @Test
    fun `entries per kind replace F5 and an F5 that differs is flagged`() {
        val a = freelancer("F1" to listOf("civil", "royalties"), "F2" to listOf("individuals"), "F5" to "3500.00")
        val c = compute(input(a, listOf(own("o1", "304", "2000.00"), own("o2", "307", "1000.00"))))
        c.incomes.map { it.code } shouldContainExactly listOf("304", "307")
        c.issue("typed_income_differs")!!.refs shouldBe listOf("answer:F5", "item:o1", "item:o2")
        c.codes() shouldNotContain "income_kinds_need_split"
    }

    @Test
    fun `a self-insured person paid by companies without slips or typed income is warned`() {
        val a = freelancer("F3" to "yes", "F6" to "1000.00", "F7" to 12)
        compute(input(a)).codes() shouldContain "company_income_missing"
        compute(input(a, listOf(own("o1", "307", "6000.00", "payer_eik" to "898989898")))).codes() shouldNotContain "company_income_missing"
    }

    @Test
    fun `a rent code in a business entry is refused`() {
        val c = compute(input(freelancer("F2" to listOf("individuals"), "F5" to "1.00"), listOf(own("o1", "401", "100.00"))))
        c.issue("item_field_missing")!!.refs shouldBe listOf("item:o1")
    }

    @Test
    fun `other sources count only on their path, and an entry of a payer with a certificate is not added twice`() {
        val certificate =
            CaseDocumentItem(
                "c1",
                "sb_45_7",
                "TYPED",
                mapOf(
                    "payer_eik" to "565656565",
                    "income_603" to "300.00",
                    "income_606" to "200.00",
                    "tax_withheld" to "50.00",
                ),
            )
        val entry = other("o1", "603", "300.00", "payer_eik" to "565656565")
        val path = answers(listOf("other_sources"), "O1" to listOf("interest"), "O2" to "company")
        val c = compute(input(path, listOf(certificate, entry)))
        c.incomes.map { it.code } shouldContainExactly listOf("603", "606")
        c.incomes.map { it.taxWithheld.toPlainString() } shouldContainExactly listOf("50.00", "0.00")
        c.incomes.all { it.expenseRate == null && it.statutoryExpenses.signum() == 0 } shouldBe true
        c.issue("other_income_covered_by_certificate")!!.refs shouldBe listOf("item:o1")
        val elsewhere = compute(input(employee(), listOf(employer("e1", "1000.00", "100.00"), entry)))
        elsewhere.issue("income_item_unused")!!.refs shouldBe listOf("item:o1")
    }

    @Test
    fun `the other sources path without a source warns, an NRA row of code 606 is enough`() {
        val path = answers(listOf("other_sources"), "O1" to listOf("other", "unsure"), "O2" to "individual")
        val none = compute(input(path))
        none.codes() shouldContain "other_income_missing"
        none.codes() shouldContain "other_income_kind_unsure"
        val row = compute(input(path, listOf(nra("n1", "565656565", "606", "700.00"))))
        row.incomes.single().category shouldBe IncomeCategory.OTHER
        row.codes() shouldNotContain "other_income_missing"
    }
}
