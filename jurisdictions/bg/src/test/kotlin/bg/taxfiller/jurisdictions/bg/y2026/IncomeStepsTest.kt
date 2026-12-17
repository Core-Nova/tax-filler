package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.model.IncomeCategory
import bg.taxfiller.jurisdictions.bg.model.MissingKind
import bg.taxfiller.jurisdictions.bg.model.Severity
import bg.taxfiller.jurisdictions.bg.y2026.Cases.answers
import bg.taxfiller.jurisdictions.bg.y2026.Cases.certificate
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employee
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employer
import bg.taxfiller.jurisdictions.bg.y2026.Cases.input
import bg.taxfiller.jurisdictions.bg.y2026.Cases.issue
import bg.taxfiller.jurisdictions.bg.y2026.Cases.slip
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

private fun freelanceAnswers(
    f1: String = "civil",
    vararg extra: Pair<String, Any?>,
) = answers(listOf("freelance"), "F1" to f1, "F2" to listOf("companies"), "F3" to "no", "F4" to "withheld", *extra)

class IncomeStepsTest {
    @Test
    fun `an employer certificate becomes one employment income`() {
        val c = compute(employee("18000.00", "1800.00"))
        c.incomes.size shouldBe 1
        val i = c.incomes.single()
        i.category shouldBe IncomeCategory.EMPLOYMENT
        i.appendix shouldBe "1"
        i.gross.toPlainString() shouldBe "18000.00"
        i.taxable.toPlainString() shouldBe "18000.00"
        i.taxWithheld.toPlainString() shouldBe "1800.00"
        i.refs shouldBe listOf("item:e1")
        c.currency shouldBe "EUR"
    }

    @Test
    fun `column 5 is before contributions, so the contributions come off it`() {
        val items = listOf(employer("e1", "17000.00", "1700.00", "contributions_withheld" to "1000.00"))
        val c = compute(input(answers(listOf("employed"), "E1" to "1"), items))
        val i = c.incomes.single()
        i.gross.toPlainString() shouldBe "17000.00"
        i.contributions.toPlainString() shouldBe "1000.00"
        i.taxable.toPlainString() shouldBe "16000.00"
    }

    @Test
    fun `the tax to deduct is row 20, not the advance tax of column 9`() {
        val item = employer("e1", "20000.00", "1650.00", "main_employer" to "true", "advance_tax" to "1720.00")
        compute(input(answers(listOf("employed"), "E1" to "1"), listOf(item))).tax.withheld.toPlainString() shouldBe "1650.00"
    }

    @Test
    fun `an item confirmed before row 20 existed is read through tax_withheld`() {
        val item = CaseDocumentItem("e1", "sb_45_1", "TYPED", mapOf("taxable_income" to "20000.00", "tax_withheld" to "1800.00"))
        val c = compute(input(answers(listOf("employed"), "E1" to "1"), listOf(item)))
        c.tax.withheld.toPlainString() shouldBe "1800.00"
        c.codes().shouldBeEmpty()
    }

    @Test
    fun `without row 20 a certificate from an employer that is not the main one uses column 9, a main one does not`() {
        val other = CaseDocumentItem("e1", "sb_45_1", "TYPED", mapOf("taxable_income" to "20000.00", "advance_tax" to "1724.40"))
        compute(input(answers(listOf("employed"), "E1" to "1"), listOf(other))).tax.withheld.toPlainString() shouldBe "1724.40"
        val main = CaseDocumentItem("e1", "sb_45_1", "TYPED", other.fields + ("main_employer" to "true"))
        val c = compute(input(answers(listOf("employed"), "E1" to "1"), listOf(main)))
        c.incomes.shouldBeEmpty()
        c.codes() shouldContain "item_field_missing"
    }

    @Test
    fun `a seafarer's base (code 103) is 10 percent of column 5 less contributions`() {
        val item = employer("e1", "50000.00", "1000.00", "contributions_withheld" to "6890.00", "income_code" to "103")
        val i = compute(input(answers(listOf("employed"), "E1" to "1"), listOf(item))).incomes.single()
        i.gross.toPlainString() shouldBe "50000.00"
        // (50000.00 - 6890.00) x 10% = 4311.00
        i.taxable.toPlainString() shouldBe "4311.00"
    }

    @Test
    fun `an unknown income code is not computed`() {
        val item = employer("e1", "50000.00", "1000.00", "income_code" to "104")
        val c = compute(input(answers(listOf("employed"), "E1" to "1"), listOf(item)))
        c.incomes.shouldBeEmpty()
        c.codes() shouldContain "item_field_missing"
    }

    @Test
    fun `another employer's row on the main employer's certificate becomes its own income`() {
        val main =
            employer(
                "e1",
                "20000.00",
                "2600.00",
                "main_employer" to "true",
                "contributions_withheld" to "2756.00",
                "other_1_eik" to "000000019",
                "other_1_income" to "6000.00",
                "other_1_contributions" to "826.80",
            )
        val c = compute(input(answers(listOf("employed"), "E1" to "2"), listOf(main)))
        c.incomes.map { it.taxable.toPlainString() } shouldBe listOf("17244.00", "5173.20")
        c.incomes.map { it.taxWithheld.toPlainString() } shouldBe listOf("2600.00", "0.00")
        c.incomes[1].refs shouldBe listOf("item:e1")
    }

    @Test
    fun `the other employer's own certificate is not counted again`() {
        val main =
            employer("e1", "20000.00", "2600.00", "main_employer" to "true", "other_1_eik" to "000000019", "other_1_income" to "6000.00")
        val same = employer("e2", "6000.00", "600.00", "employer_eik" to "000000019")
        val c = compute(input(answers(listOf("employed"), "E1" to "2"), listOf(main, same)))
        c.totalBase.toPlainString() shouldBe "26000.00"
        c.tax.withheld.toPlainString() shouldBe "2600.00"
        c.issue("employer_income_on_main_certificate")!!.refs shouldBe listOf("item:e2", "item:e1")
        c.codes() shouldNotContain "duplicate_employer_income"
    }

    @Test
    fun `different amounts for the same employer are counted once from the main certificate and flagged`() {
        val main =
            employer("e1", "20000.00", "2600.00", "main_employer" to "true", "other_1_eik" to "000000019", "other_1_income" to "6000.00")
        val differs = employer("e2", "6500.00", "650.00", "employer_eik" to "000000019")
        val c = compute(input(answers(listOf("employed"), "E1" to "2"), listOf(main, differs)))
        c.totalBase.toPlainString() shouldBe "26000.00"
        c.codes() shouldContain "duplicate_employer_income"
    }

    @Test
    fun `two certificates from one employer for one year count once`() {
        val a = employer("e1", "6000.00", "600.00", "employer_eik" to "000000019", "tax_year" to "2026")
        val b = employer("e2", "6000.00", "600.00", "employer_eik" to "000000019", "tax_year" to "2026")
        val c = compute(input(answers(listOf("employed"), "E1" to "2"), listOf(a, b)))
        c.totalBase.toPlainString() shouldBe "6000.00"
        c.issue("duplicate_employer_income")!!.refs shouldBe listOf("item:e1", "item:e2")
    }

    @Test
    fun `two employers add up`() {
        val items = listOf(employer("e1", "12000.00", "1200.00"), employer("e2", "6000.00", "450.00"))
        val c = compute(input(answers(listOf("employed"), "E1" to "2"), items))
        c.incomes.map { it.id } shouldBe listOf("inc-1", "inc-2")
        c.totalBase.toPlainString() shouldBe "18000.00"
        c.tax.withheld.toPlainString() shouldBe "1650.00"
    }

    @Test
    fun `a certificate without a required value is not computed and says what is missing`() {
        val item = CaseDocumentItem("e1", "sb_45_1", "TYPED", mapOf("taxable_income" to "9000.00"))
        val calc = Cases.calculate(input(answers(listOf("employed"), "E1" to "1"), listOf(item)))
        calc.computation.incomes.shouldBeEmpty()
        calc.computation.issues
            .single { it.code == "item_field_missing" }
            .severity shouldBe Severity.ERROR
        val gap = calc.missingDetails.single()
        gap.kind shouldBe MissingKind.DETAIL
        gap.key shouldBe "sb_45_1.tax_total"
        gap.refs shouldBe listOf("item:e1")
    }

    @Test
    fun `an amount that is not a number is an error and never an exception`() {
        val c = compute(employee("12 000", "1200.00"))
        c.codes() shouldContain "invalid_amount"
        c.incomes.shouldBeEmpty()
    }

    @Test
    fun `no certificate at all warns that employment income is missing`() {
        val c = compute(input(answers(listOf("employed"), "E1" to "1")))
        c.codes() shouldBe listOf("employment_income_missing")
        c.totalBase.toPlainString() shouldBe "0.00"
    }

    @Test
    fun `a certificate the answers do not expect is ignored with a warning`() {
        val c = compute(input(answers(listOf("rent")), listOf(employer("e1", "100.00", "10.00"))))
        c.incomes.shouldBeEmpty()
        c.codes() shouldContain "income_item_unused"
    }

    @Test
    fun `a certificate for another year warns`() {
        val item = employer("e1", "100.00", "10.00", "tax_year" to "2025")
        compute(input(answers(listOf("employed"), "E1" to "1"), listOf(item))).codes() shouldContain "item_year_mismatch"
    }

    @Test
    fun `relief rows of the certificate are kept per type as already applied`() {
        val item = employer("e1", "18000.00", "1500.00", "main_employer" to "true", "relief_working_capacity" to "4049.43")
        val c = compute(input(answers(listOf("employed"), "E1" to "1"), listOf(item)))
        val applied = c.reliefs.single()
        applied.key shouldBe "working_capacity"
        applied.allowed.toPlainString() shouldBe "4049.43"
        applied.alreadyApplied.toPlainString() shouldBe "4049.43"
        applied.refs shouldBe listOf("item:e1")
        c.taxableBase.toPlainString() shouldBe "13950.57"
    }

    @Test
    fun `the annual base and the main employer box alone apply no relief`() {
        val item = employer("e1", "18000.00", "1500.00", "annual_tax_base" to "15000.00", "main_employer" to "true")
        val c = compute(input(answers(listOf("employed"), "E1" to "1"), listOf(item)))
        c.reliefs.shouldBeEmpty()
        c.taxableBase.toPlainString() shouldBe "18000.00"
    }

    @Test
    fun `freelance income takes 25 percent statutory expenses and contributions off`() {
        val items = listOf(certificate("c1", "20000.00", "1500.00", "contributions_withheld" to "1000.00"))
        val c = compute(input(freelanceAnswers(), items))
        val i = c.incomes.single()
        i.category shouldBe IncomeCategory.FREELANCE
        i.appendix shouldBe "3"
        i.statutoryExpenses.toPlainString() shouldBe "5000.00"
        i.contributions.toPlainString() shouldBe "1000.00"
        i.taxable.toPlainString() shouldBe "14000.00"
    }

    @Test
    fun `royalties take 40 percent`() {
        val c = compute(input(freelanceAnswers("royalties"), listOf(certificate("c1", "10000.00", "0.00"))))
        c.incomes
            .single()
            .statutoryExpenses
            .toPlainString() shouldBe "4000.00"
        c.incomes
            .single()
            .taxable
            .toPlainString() shouldBe "6000.00"
    }

    @Test
    fun `farming without F1A is taken as a registered farmer with a warning`() {
        val c = compute(input(freelanceAnswers("farming"), listOf(certificate("c1", "10000.00", "0.00"))))
        c.incomes
            .single()
            .statutoryExpenses
            .toPlainString() shouldBe "6000.00"
        c.incomes.single().code shouldBe "301"
        c.codes() shouldContain "income_code_assumed"
        val other = compute(input(freelanceAnswers("farming", "F1A" to "other"), listOf(certificate("c1", "10000.00", "0.00"))))
        other.incomes.single().code shouldBe "302"
        other.incomes
            .single()
            .statutoryExpenses
            .toPlainString() shouldBe "4000.00"
        other.codes() shouldNotContain "income_code_assumed"
    }

    @Test
    fun `statutory expenses round half up at the row`() {
        // 100.10 x 25% = 25.025 -> 25.03
        val c = compute(input(freelanceAnswers(), listOf(certificate("c1", "100.10", "0.00"))))
        c.incomes
            .single()
            .statutoryExpenses
            .toPlainString() shouldBe "25.03"
        c.incomes
            .single()
            .taxable
            .toPlainString() shouldBe "75.07"
    }

    @Test
    fun `without a freelance category the income is not computed`() {
        val a = freelanceAnswers().filterKeys { it != "F1" }
        val c = compute(input(a, listOf(certificate("c1", "100.00", "0.00"))))
        c.incomes.shouldBeEmpty()
        c.issues.single { it.code == "answer_missing" }.refs shouldBe listOf("answer:F1")
    }

    @Test
    fun `a payment slip counts when no certificate covers its payer`() {
        val slip = CaseDocumentItem("s1", "smetka_izplateni_sumi", "TYPED", mapOf("gross_amount" to "8000.00", "tax_withheld" to "600.00"))
        val c = compute(input(freelanceAnswers(), listOf(slip)))
        c.incomes
            .single()
            .statutoryExpenses
            .toPlainString() shouldBe "2000.00"
        c.incomes
            .single()
            .taxWithheld
            .toPlainString() shouldBe "600.00"
    }

    @Test
    fun `a payment slip from a payer whose certificate is there is not added twice`() {
        val cert = certificate("c1", "8000.00", "600.00", "payer_eik" to "000000000")
        val slip = CaseDocumentItem("s1", "smetka_izplateni_sumi", "TYPED", mapOf("gross_amount" to "8000.00", "payer_eik" to "000000000"))
        val c = compute(input(freelanceAnswers(), listOf(cert, slip)))
        c.incomes.size shouldBe 1
        c.codes() shouldContain "slip_covered_by_certificate"
    }

    @Test
    fun `typed income from private people has expenses and takes the advance tax paid`() {
        val a =
            answers(
                listOf("freelance"),
                "F1" to "profession",
                "F2" to listOf("individuals"),
                "F3" to "no",
                "F4" to "self",
                "F5" to "4000.00",
            )
        val c = compute(input(a, details = mapOf("advance.freelance" to "300.00")))
        val i = c.incomes.single()
        i.refs shouldBe listOf("answer:F5")
        i.statutoryExpenses.toPlainString() shouldBe "1000.00"
        i.taxable.toPlainString() shouldBe "3000.00"
        i.advancePaid.toPlainString() shouldBe "300.00"
    }

    @Test
    fun `advance tax paid by the person with no amount given is a warning and a missing detail`() {
        val a =
            answers(
                listOf("freelance"),
                "F1" to "profession",
                "F2" to listOf("individuals"),
                "F3" to "no",
                "F4" to "self",
                "F5" to "4000.00",
            )
        val calc = Cases.calculate(input(a))
        calc.computation.codes() shouldContain "advance_tax_amount_missing"
        calc.missingDetails.map { it.key } shouldBe listOf("advance.freelance")
        calc.computation.incomes
            .single()
            .advancePaid
            .toPlainString() shouldBe "0.00"
    }

    @Test
    fun `rent from a person has 10 percent expenses`() {
        val a = answers(listOf("rent"), "R1" to "1", "R2" to "individual", "R3" to "6000.00", "R4" to "none", "R5" to "no")
        val i = compute(input(a)).incomes.single()
        i.category shouldBe IncomeCategory.RENT
        i.appendix shouldBe "4"
        i.statutoryExpenses.toPlainString() shouldBe "600.00"
        i.taxable.toPlainString() shouldBe "5400.00"
        i.advancePaid.toPlainString() shouldBe "0.00"
    }

    @Test
    fun `the ownership share applies before the expenses and advance tax is taken from the answer`() {
        val a =
            answers(
                listOf("rent"),
                "R1" to "1",
                "R2" to "individual",
                "R3" to "6000.00",
                "R4" to "all",
                "R4A" to "202.50",
                "R5" to "yes",
                "R5A" to "50",
            )
        val i = compute(input(a)).incomes.single()
        i.gross.toPlainString() shouldBe "3000.00"
        i.statutoryExpenses.toPlainString() shouldBe "300.00"
        i.taxable.toPlainString() shouldBe "2700.00"
        i.advancePaid.toPlainString() shouldBe "202.50"
        i.refs shouldContain "answer:R5A"
    }

    @Test
    fun `rent from a company comes from the certificate with tax withheld`() {
        val a = answers(listOf("rent"), "R1" to "1", "R2" to "company", "R5" to "no")
        val c = compute(input(a, listOf(certificate("c1", "12000.00", "1080.00"))))
        val i = c.incomes.single()
        i.category shouldBe IncomeCategory.RENT
        i.statutoryExpenses.toPlainString() shouldBe "1200.00"
        i.taxable.toPlainString() shouldBe "10800.00"
        i.taxWithheld.toPlainString() shouldBe "1080.00"
    }

    @Test
    fun `a company certificate that could be freelance or rent is not guessed`() {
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
        val c = compute(input(a, listOf(certificate("c1", "5000.00", "0.00"))))
        c.incomes.shouldBeEmpty()
        c.issues.single { it.code == "income_kind_ambiguous" }.refs shouldBe listOf("item:c1")
    }

    @Test
    fun `a shared property without a share is an error and not guessed`() {
        val a = answers(listOf("rent"), "R1" to "1", "R2" to "individual", "R3" to "6000.00", "R4" to "none", "R5" to "yes")
        val c = compute(input(a))
        c.incomes.shouldBeEmpty()
        c.issues.single { it.code == "answer_missing" }.refs shouldBe listOf("answer:R5A")
    }
}
