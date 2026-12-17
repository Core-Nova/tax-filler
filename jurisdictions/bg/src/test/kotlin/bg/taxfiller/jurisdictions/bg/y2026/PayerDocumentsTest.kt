package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.model.IncomeCategory
import bg.taxfiller.jurisdictions.bg.y2026.Cases.annual
import bg.taxfiller.jurisdictions.bg.y2026.Cases.answers
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.input
import bg.taxfiller.jurisdictions.bg.y2026.Cases.slip
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

private fun business(
    f1: String = "civil",
    vararg extra: Pair<String, Any?>,
) = answers(listOf("freelance"), "F1" to f1, "F2" to listOf("companies"), "F3" to "no", "F4" to "withheld", *extra)

/** DX06 to DX08: the certificate under чл. 45, ал. 5 by column, the payment slip by the rate of row 2, codes per income. */
class PayerDocumentsTest {
    @Test
    fun `each filled column of the certificate is its own income with the rate of its code group`() {
        val item =
            annual(
                "a1",
                "income_302_305" to "10000.00",
                "tax_302_305" to "600.00",
                "income_306_307" to "8000.00",
                "contributions_306_307" to "500.00",
                "tax_306_307" to "550.00",
                "code_302_305" to "304",
            )
        val c = compute(input(business(), listOf(item)))
        c.incomes.map { it.code } shouldContainExactly listOf("304", "307")
        c.incomes.map { it.expenseRate } shouldContainExactly listOf("40", "25")
        c.incomes.map { it.statutoryExpenses.toPlainString() } shouldContainExactly listOf("4000.00", "2000.00")
        c.incomes.map { it.taxable.toPlainString() } shouldContainExactly listOf("6000.00", "5500.00")
        c.incomes.map { it.taxWithheld.toPlainString() } shouldContainExactly listOf("600.00", "550.00")
        c.incomes.all { it.payerEik == "000000000" && it.refs == listOf("item:a1") } shouldBe true
        c.codes().shouldBeEmpty()
    }

    @Test
    fun `a lawyer's income in the 306 and 307 column takes 40 percent`() {
        val chosen = compute(input(business(), listOf(annual("a1", "income_306_307" to "10000.00", "code_306_307" to "3061"))))
        chosen.incomes.single().code shouldBe "3061"
        chosen.incomes
            .single()
            .statutoryExpenses
            .toPlainString() shouldBe "4000.00"
        val answered = compute(input(business("lawyer"), listOf(annual("a1", "income_306_307" to "10000.00"))))
        answered.incomes.single().code shouldBe "3061"
        answered.incomes.single().expenseRate shouldBe "40"
    }

    @Test
    fun `a column whose code neither the item nor the answers give keeps the column rate and warns`() {
        val c = compute(input(business("royalties"), listOf(annual("a1", "income_306_307" to "1000.00"))))
        c.incomes.single().code shouldBe null
        c.incomes.single().expenseRate shouldBe "25"
        c.codes() shouldContain "income_code_unknown"
    }

    @Test
    fun `the 301 and the rent columns need no code`() {
        val a =
            answers(
                listOf("freelance", "rent"),
                "F1" to "civil",
                "F2" to listOf("companies"),
                "F3" to "no",
                "F4" to "withheld",
                "R1" to "1",
                "R2" to "company",
                "R5" to "no",
            )
        val item = annual("a1", "income_301" to "5000.00", "income_401_403" to "12000.00", "tax_401_403" to "1080.00")
        val c = compute(input(a, listOf(item)))
        c.incomes.map { it.code } shouldContainExactly listOf("301", "401")
        c.incomes.map { it.category } shouldContainExactly listOf(IncomeCategory.FREELANCE, IncomeCategory.RENT)
        c.incomes.map { it.appendix } shouldContainExactly listOf("3", "4")
        c.incomes.map { it.taxable.toPlainString() } shouldContainExactly listOf("2000.00", "10800.00")
        c.codes() shouldNotContain "income_code_unknown"
    }

    @Test
    fun `a certificate with no column filled is an error`() {
        val c = compute(input(business(), listOf(annual("a1"))))
        c.incomes.shouldBeEmpty()
        c.codes() shouldContain "certificate_columns_empty"
    }

    @Test
    fun `the rent column without rent in the answers is unused`() {
        val c = compute(input(business(), listOf(annual("a1", "income_401_403" to "1000.00"))))
        c.incomes.shouldBeEmpty()
        c.codes() shouldContain "income_item_unused"
    }

    @Test
    fun `a slip's code group follows the rate of row 2 and the answer picks the code inside the group`() {
        val c = compute(input(business("civil"), listOf(slip("s1", "1000.00", "400.00"), slip("s2", "2000.00", "500.00"))))
        // 40%: civil (307) is not in the group, so no code; 25%: civil gives 307
        c.incomes.map { it.code } shouldContainExactly listOf(null, "307")
        c.incomes.map { it.statutoryExpenses.toPlainString() } shouldContainExactly listOf("400.00", "500.00")
        c.codes() shouldContain "income_code_unknown"
    }

    @Test
    fun `a slip rate within one unit of rounding is recognised, one that fits no rate is an error`() {
        val near = compute(input(business(), listOf(slip("s1", "100.10", "25.50"))))
        near.incomes.single().expenseRate shouldBe "25"
        near.incomes
            .single()
            .statutoryExpenses
            .toPlainString() shouldBe "25.03"
        val odd = compute(input(business(), listOf(slip("s1", "1000.00", "333.00"))))
        odd.incomes.shouldBeEmpty()
        odd.codes() shouldContain "slip_expense_rate_unknown"
    }

    @Test
    fun `a chosen code wins over the slip rate and the difference is flagged`() {
        val c = compute(input(business(), listOf(slip("s1", "1000.00", "250.00", "income_code" to "3061"))))
        c.incomes.single().code shouldBe "3061"
        c.incomes
            .single()
            .statutoryExpenses
            .toPlainString() shouldBe "400.00"
        c.codes() shouldContain "slip_code_rate_mismatch"
    }

    @Test
    fun `a rent slip from a company tenant goes to Appendix 4 without contributions`() {
        val a = answers(listOf("rent"), "R1" to "1", "R2" to "company", "R5" to "no")
        val c = compute(input(a, listOf(slip("s1", "1000.00", "100.00", "tax_withheld" to "90.00", "contributions_withheld" to "5.00"))))
        val i = c.incomes.single()
        i.category shouldBe IncomeCategory.RENT
        i.code shouldBe "401"
        i.contributions.toPlainString() shouldBe "0.00"
        i.taxable.toPlainString() shouldBe "900.00"
        i.taxWithheld.toPlainString() shouldBe "90.00"
    }

    @Test
    fun `a slip confirmed before row 2 was an amount is read through expense_percent`() {
        val old =
            bg.taxfiller.jurisdiction.CaseDocumentItem(
                "s1",
                "smetka_izplateni_sumi",
                "TYPED",
                mapOf("gross_amount" to "1000.00", "expense_percent" to "40", "payment_date" to "2026-03-01"),
            )
        val c = compute(input(business("royalties"), listOf(old)))
        c.incomes.single().code shouldBe "304"
        c.incomes
            .single()
            .statutoryExpenses
            .toPlainString() shouldBe "400.00"
    }

    @Test
    fun `slips of a payer whose annual certificate is there are not counted again`() {
        val c =
            compute(
                input(
                    business(),
                    listOf(annual("a1", "income_306_307" to "2000.00"), slip("s1", "1000.00", "250.00", "payer_eik" to "000000000")),
                ),
            )
        c.incomes.size shouldBe 1
        c.codes() shouldContain "slip_covered_by_certificate"
    }

    @Test
    fun `a company payer with no document warns that its income is missing`() {
        compute(input(business())).codes() shouldContain "company_income_missing"
        compute(input(business(), listOf(slip("s1", "1000.00", "250.00")))).codes() shouldNotContain "company_income_missing"
    }

    @Test
    fun `Appendix 3 rows by expense column and Part I payers of 307`() {
        val item = annual("a1", "income_302_305" to "10000.00", "code_302_305" to "304", "income_306_307" to "8000.00")
        val a = business("civil", "F2" to listOf("companies", "individuals"), "F5" to "3000.00")
        val rows = compute(input(a, listOf(item))).formRows.associate { it.code to it.value.toPlainString() }
        rows["app3.II.c40.income"] shouldBe "10000.00"
        rows["app3.II.c40.expenses"] shouldBe "4000.00"
        rows["app3.II.c25.income"] shouldBe "11000.00"
        rows["app3.II.c25.expenses"] shouldBe "2750.00"
        rows["app3.I.payer304[1].amount"] shouldBe "10000.00"
        rows["app3.I.payer307[1].amount"] shouldBe "8000.00"
        rows["app3.I.other307"] shouldBe "3000.00"
    }
}
