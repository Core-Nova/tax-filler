package bg.taxfiller.engine.rules.y2026

import bg.taxfiller.engine.model.CaseItem
import bg.taxfiller.engine.model.Equalisation
import bg.taxfiller.engine.model.Income
import bg.taxfiller.engine.model.IncomeCategory
import bg.taxfiller.engine.model.Transfer
import bg.taxfiller.engine.rules.Money
import java.math.BigDecimal

/** The incomes of a case and the relief the employers already applied (see [ReliefApplier2026]). */
data class IncomeResult(
    val incomes: List<Income>,
    val employerApplied: BigDecimal,
    val employerRefs: List<String>,
    val transfers: List<Transfer> = emptyList(),
    val equalisation: Equalisation? = null,
)

private data class Amounts(
    val gross: BigDecimal,
    val expenses: BigDecimal = BigDecimal.ZERO,
    val contributions: BigDecimal = BigDecimal.ZERO,
    val withheld: BigDecimal = BigDecimal.ZERO,
    val advance: BigDecimal = BigDecimal.ZERO,
)

private enum class CertificateKind { FREELANCE, RENT, AMBIGUOUS, NONE }

/**
 * Steps 1 and 3 of the 2026 order: one income per source, statutory expenses from the category's
 * percentage, contributions paid by the person taken off the base of the category.
 */
class IncomeBuilder2026(
    private val run: Run2026,
) {
    private val incomes = mutableListOf<Income>()
    private var employerApplied = BigDecimal.ZERO
    private val employerRefs = mutableListOf<String>()

    fun build(): IncomeResult {
        val kind = certificateKind()
        val certificates = run.itemsOf(CERTIFICATE)
        employment()
        freelance(certificates.takeIf { kind == CertificateKind.FREELANCE }.orEmpty())
        rent(certificates.takeIf { kind == CertificateKind.RENT }.orEmpty())
        val sales = sales()
        certificateIssues(kind, certificates)
        return IncomeResult(incomes.toList(), employerApplied, employerRefs.toList(), sales.transfers)
    }

    /** Sales (H18): every taxed part becomes an income of category TRANSFER (appendix 5). */
    private fun sales(): SalesResult {
        val result = SalesBuilder2026(run).build()
        result.incomes.forEach { add(IncomeCategory.TRANSFER, it.refs, Amounts(gross = it.gross, expenses = it.expenses)) }
        return result
    }

    /** Which income a company's certificate (sb_45_4) is for follows from the answers; when both fit, it cannot be told. */
    private fun certificateKind(): CertificateKind {
        val freelance = run.includes("S1", "freelance") && run.includes("F2", "companies")
        val rent = run.includes("S1", "rent") && (run.eq("R2", "company") || run.eq("R2", "both"))
        return when {
            freelance && rent -> CertificateKind.AMBIGUOUS
            freelance -> CertificateKind.FREELANCE
            rent -> CertificateKind.RENT
            else -> CertificateKind.NONE
        }
    }

    private fun certificateIssues(
        kind: CertificateKind,
        certificates: List<CaseItem>,
    ) {
        val ref = certificates.map { "item:${it.id}" }
        when (kind) {
            CertificateKind.AMBIGUOUS -> ref.forEach { run.error("income_kind_ambiguous", it) }
            CertificateKind.NONE -> ref.forEach { run.warning("income_item_unused", it) }
            else -> Unit
        }
        if (kind != CertificateKind.NONE && certificates.isEmpty()) run.warning("company_income_missing", "answer:S1")
    }

    private fun add(
        category: IncomeCategory,
        refs: List<String>,
        a: Amounts,
    ) {
        val gross = Money.round(a.gross)
        val expenses = Money.round(a.expenses)
        val contributions = Money.round(a.contributions)
        val taxable = (gross - expenses - contributions).max(Money.zero())
        incomes +=
            Income(
                id = "inc-${incomes.size + 1}",
                category = category,
                appendix = run.params.text("appendix.${category.name.lowercase()}"),
                refs = refs,
                gross = gross,
                statutoryExpenses = expenses,
                contributions = contributions,
                taxable = taxable,
                taxWithheld = Money.round(a.withheld),
                advancePaid = Money.round(a.advance),
            )
    }

    private fun statutory(
        gross: BigDecimal,
        percent: BigDecimal,
    ): BigDecimal = Money.round(Money.percentOf(gross, percent))

    private fun checkYear(f: ItemFields) {
        val year = f.text("tax_year") ?: return
        if (year != run.taxYear.toString()) run.warning("item_year_mismatch", f.ref)
    }

    // ---- employment

    private fun employment() {
        val items = run.itemsOf(EMPLOYER_CERTIFICATE)
        if (!run.includes("S1", "employed")) {
            items.forEach { run.warning("income_item_unused", "item:${it.id}") }
            return
        }
        if (items.isEmpty()) run.warning("employment_income_missing", "answer:S1")
        items.forEach { employmentItem(ItemFields(run, it)) }
    }

    private fun employmentItem(f: ItemFields) {
        checkYear(f)
        if (!f.requireAmounts("taxable_income", "tax_withheld")) return
        val taxable = f.amount("taxable_income") ?: return
        val withheld = f.amount("tax_withheld") ?: return
        val contributions = f.amount("contributions_withheld") ?: BigDecimal.ZERO
        // the certificate's taxable income is already after the contributions: gross adds them back
        add(
            IncomeCategory.EMPLOYMENT,
            listOf(f.ref),
            Amounts(gross = taxable + contributions, contributions = contributions, withheld = withheld),
        )
        noteEmployerRelief(f, taxable)
    }

    /** With an annual reconciliation the employer has already taken reliefs off: taxable income minus annual base. */
    private fun noteEmployerRelief(
        f: ItemFields,
        taxable: BigDecimal,
    ) {
        val annualBase = f.amount("annual_tax_base") ?: return
        if (!f.flag("reconciliation_done")) return
        val applied = (taxable - annualBase).max(BigDecimal.ZERO)
        if (applied.signum() > 0) {
            employerApplied += applied
            employerRefs += f.ref
        }
    }

    // ---- freelance and civil contracts

    private fun freelanceExpenseKey(): String? =
        when (run.answer("F1")?.toString()) {
            "civil", "profession" -> "expense.freelance.general"
            "royalties" -> "expense.freelance.royalties"
            "farming" -> "expense.freelance.farming"
            else -> null
        }

    private fun freelance(certificates: List<CaseItem>) {
        val slips = run.itemsOf(SLIP)
        if (!run.includes("S1", "freelance")) {
            slips.forEach { run.warning("income_item_unused", "item:${it.id}") }
            return
        }
        val expenseKey = freelanceExpenseKey()
        if (expenseKey == null || run.answer("F2") == null) {
            run.error("answer_missing", if (expenseKey == null) "answer:F1" else "answer:F2")
            return
        }
        val percent = run.params.number(expenseKey)
        val fields = certificates.map { ItemFields(run, it) }
        fields.forEach { certificate(it, percent, IncomeCategory.FREELANCE) }
        val covered = fields.mapNotNull { it.text("payer_eik") }.toSet()
        slips.forEach { slip(ItemFields(run, it), percent, covered) }
        typedFreelance(percent)
    }

    /** A certificate from a company: gross, tax withheld and contributions come from the document. */
    private fun certificate(
        f: ItemFields,
        percent: BigDecimal,
        category: IncomeCategory,
    ) {
        checkYear(f)
        if (!f.requireAmounts("gross_total", "tax_withheld")) return
        val gross = f.amount("gross_total") ?: return
        val withheld = f.amount("tax_withheld") ?: return
        val contributions = if (category == IncomeCategory.RENT) null else f.amount("contributions_withheld")
        add(
            category,
            listOf(f.ref),
            Amounts(
                gross = gross,
                expenses = statutory(gross, percent),
                contributions = contributions ?: BigDecimal.ZERO,
                withheld = withheld,
            ),
        )
    }

    private fun slip(
        f: ItemFields,
        percent: BigDecimal,
        covered: Set<String>,
    ) {
        val payer = f.text("payer_eik")
        if (payer != null && payer in covered) {
            run.warning("slip_covered_by_certificate", f.ref)
            return
        }
        if (!f.requireAmounts("gross_amount")) return
        val gross = f.amount("gross_amount") ?: return
        add(
            IncomeCategory.FREELANCE,
            listOf(f.ref),
            Amounts(
                gross = gross,
                expenses = statutory(gross, percent),
                contributions = f.amount("contributions_withheld") ?: BigDecimal.ZERO,
                withheld = f.amount("tax_withheld") ?: BigDecimal.ZERO,
            ),
        )
    }

    /** F5: money from private people and clients abroad, typed; the advance tax paid by the person goes on it. */
    private fun typedFreelance(percent: BigDecimal) {
        val advance = advanceTaxPaid()
        val asked = run.includes("F2", "individuals") || run.includes("F2", "abroad")
        val gross = if (asked) run.amountAnswer("F5") else null
        if (asked && gross == null) run.error("answer_missing", "answer:F5")
        if (gross == null) {
            attachAdvance(advance)
            return
        }
        add(
            IncomeCategory.FREELANCE,
            listOf("answer:F5"),
            Amounts(gross = gross, expenses = statutory(gross, percent), advance = advance),
        )
    }

    private fun advanceTaxPaid(): BigDecimal {
        if (!(run.eq("F4", "self") || run.eq("F4", "both"))) return BigDecimal.ZERO
        val paid = run.detail("advance.freelance")
        if (paid == null) {
            run.needDetail("advance.freelance", listOf("answer:F4"))
            run.warning("advance_tax_amount_missing", "answer:F4")
            return BigDecimal.ZERO
        }
        return paid
    }

    /** Advance tax with no typed income goes on the first freelance income of a document, else it cannot be used. */
    private fun attachAdvance(advance: BigDecimal) {
        if (advance.signum() == 0) return
        val index = incomes.indexOfFirst { it.category == IncomeCategory.FREELANCE }
        if (index < 0) {
            run.warning("advance_tax_unused", "answer:F4")
            return
        }
        incomes[index] = incomes[index].copy(advancePaid = Money.round(incomes[index].advancePaid + advance))
    }

    // ---- rent

    private fun rent(certificates: List<CaseItem>) {
        if (!run.includes("S1", "rent")) return
        val percent = run.params.number("expense.rent")
        when (run.answer("R2")?.toString()) {
            null -> run.error("answer_missing", "answer:R2")
            "individual", "both" -> rentFromPerson(percent)
            else -> Unit
        }
        certificates.forEach { certificate(ItemFields(run, it), percent, IncomeCategory.RENT) }
    }

    private fun rentFromPerson(percent: BigDecimal) {
        val gross = run.amountAnswer("R3")
        val share = ownershipShare()
        val advance = if (run.eq("R4", "none")) BigDecimal.ZERO else run.amountAnswer("R4A")
        when {
            gross == null -> run.error("answer_missing", "answer:R3")
            share == null -> run.error("answer_missing", "answer:R5A")
            advance == null -> run.error("answer_missing", "answer:R4A")
            else -> {
                val mine = Money.round(Money.percentOf(gross, share))
                val refs =
                    listOfNotNull("answer:R3", "answer:R5A".takeIf { run.eq("R5", "yes") }, "answer:R4A".takeIf { advance.signum() > 0 })
                add(IncomeCategory.RENT, refs, Amounts(gross = mine, expenses = statutory(mine, percent), advance = advance))
            }
        }
    }

    /** Share in percent of a co-owned property, 100 when owned alone; null when co-owned and the share is not given. */
    private fun ownershipShare(): BigDecimal? = if (run.eq("R5", "yes")) run.amountAnswer("R5A") else FULL_SHARE

    companion object {
        private const val EMPLOYER_CERTIFICATE = "sb_45_1"
        private const val CERTIFICATE = "sb_45_4"
        private const val SLIP = "smetka_izplateni_sumi"
        private val FULL_SHARE = BigDecimal(100)
    }
}
