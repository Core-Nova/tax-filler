package bg.taxfiller.engine.rules.y2026

import bg.taxfiller.engine.model.Equalisation
import bg.taxfiller.engine.model.Income
import bg.taxfiller.engine.model.IncomeCategory
import bg.taxfiller.engine.model.SecuritiesTable
import bg.taxfiller.engine.model.Transfer
import bg.taxfiller.engine.rules.Money
import java.math.BigDecimal

/** The incomes of a case and the reliefs the employers already applied, by relief key (see [ReliefApplier2026]). */
data class IncomeResult(
    val incomes: List<Income>,
    val employerReliefs: Map<String, EmployerRelief> = emptyMap(),
    val transfers: List<Transfer> = emptyList(),
    val equalisation: Equalisation? = null,
    val securities: SecuritiesTable? = null,
)

/** [basePercent]: the share of what is left after expenses and contributions that is taxable; null = all of it. */
private data class Amounts(
    val gross: BigDecimal,
    val expenses: BigDecimal = BigDecimal.ZERO,
    val contributions: BigDecimal = BigDecimal.ZERO,
    val withheld: BigDecimal = BigDecimal.ZERO,
    val advance: BigDecimal = BigDecimal.ZERO,
    val basePercent: BigDecimal? = null,
)

/** What an income of business or rent carries besides amounts: its code and rate, and the payer of a document. */
private data class Meta(
    val coded: CodedRate? = null,
    val payerEik: String? = null,
    val payerName: String? = null,
)

/**
 * Steps 1 and 3 of the 2026 order: one income per source, statutory expenses from the rate of the income code,
 * contributions paid by the person taken off the base of the category. Business and rent income from payers comes from
 * their documents ([PayerDocuments2026]): one income per certificate column or payment slip, each with its own code.
 */
class IncomeBuilder2026(
    private val run: Run2026,
) {
    private val incomes = mutableListOf<Income>()
    private val codes = IncomeCodes2026(run)

    fun build(): IncomeResult {
        val employerReliefs = employment()
        payers()
        typedFreelance()
        rentFromPerson()
        val sales = sales()
        return IncomeResult(incomes.toList(), employerReliefs, sales.transfers, securities = sales.securities)
    }

    /** Sales (H18): every taxed part becomes an income of category TRANSFER (appendix 5). */
    private fun sales(): SalesResult {
        val result = SalesBuilder2026(run).build()
        result.incomes.forEach { add(IncomeCategory.TRANSFER, it.refs, Amounts(gross = it.gross, expenses = it.expenses)) }
        return result
    }

    private fun add(
        category: IncomeCategory,
        refs: List<String>,
        a: Amounts,
        meta: Meta = Meta(),
    ) {
        val gross = Money.round(a.gross)
        val expenses = Money.round(a.expenses)
        val contributions = Money.round(a.contributions)
        val net = (gross - expenses - contributions).max(Money.zero())
        val taxable = a.basePercent?.let { Money.round(Money.percentOf(net, it)) } ?: net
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
                code = meta.coded?.code,
                expenseRate =
                    meta.coded
                        ?.rate
                        ?.stripTrailingZeros()
                        ?.toPlainString(),
                payerEik = meta.payerEik,
                payerName = meta.payerName,
            )
    }

    private fun statutory(
        gross: BigDecimal,
        coded: CodedRate,
    ): BigDecimal = Money.round(Money.percentOf(gross, coded.rate))

    // ---- employment

    /**
     * One income per certificate row ([EmploymentCertificates2026]): gross is column 5 (before contributions), the
     * contributions are columns 6 to 8, so the base is column 5 less them, as row 2 of the certificate and row 6 of
     * Appendix 1 say. Returns the reliefs the employers applied, by relief key.
     */
    private fun employment(): Map<String, EmployerRelief> {
        val items = run.itemsOf(EMPLOYER_CERTIFICATE)
        if (!run.includes("S1", "employed")) {
            items.forEach { run.warning("income_item_unused", "item:${it.id}") }
            return emptyMap()
        }
        if (items.isEmpty()) run.warning("employment_income_missing", "answer:S1")
        val result = EmploymentCertificates2026(run).build(items)
        result.rows.forEach {
            add(
                IncomeCategory.EMPLOYMENT,
                it.refs,
                Amounts(gross = it.gross, contributions = it.contributions, withheld = it.withheld, basePercent = it.basePercent),
            )
        }
        return result.reliefs
    }

    // ---- payers' documents: business (Appendix 3) and rent (Appendix 4)

    /**
     * Business needs F1 and F2 answered (as before: without them no business income is computed). A document's income
     * counts only when the answers include its kind (S1 freelance or rent); else it is unused, with a warning.
     */
    private fun payers() {
        val documents = PayerDocuments2026(run, codes)
        val freelance = run.includes("S1", "freelance")
        val businessReady = freelance && businessAnswered()
        val expected =
            (freelance && run.includes("F2", "companies")) ||
                (run.includes("S1", "rent") && (run.eq("R2", "company") || run.eq("R2", "both")))
        if (expected && !documents.any()) run.warning("company_income_missing", "answer:S1")
        documents.read().forEach { p ->
            val category = if (p.coded.rent) IncomeCategory.RENT else IncomeCategory.FREELANCE
            val counted = if (p.coded.rent) run.includes("S1", "rent") else freelance
            if (!p.coded.rent && freelance && !businessReady) return@forEach
            if (!counted) {
                p.refs.forEach { run.warning("income_item_unused", it) }
                return@forEach
            }
            val amounts =
                Amounts(
                    gross = p.gross,
                    expenses = statutory(p.gross, p.coded),
                    contributions = if (p.coded.rent) BigDecimal.ZERO else p.contributions,
                    withheld = p.withheld,
                )
            add(category, p.refs, amounts, Meta(p.coded, p.payerEik, p.payerName))
        }
    }

    /** F1 (the kind of work) and F2 (who paid) are needed for business income; an error names the first missing. */
    private fun businessAnswered(): Boolean {
        val missing = listOf("F1", "F2").firstOrNull { run.answer(it) == null } ?: return true
        run.error("answer_missing", "answer:$missing")
        return false
    }

    // ---- freelance income without a payer document

    /** F5: money from private people and clients abroad, typed, with the code of F1; the person's advance tax goes on it. */
    private fun typedFreelance() {
        if (!run.includes("S1", "freelance") || run.answer("F1") == null || run.answer("F2") == null) return
        val advance = advanceTaxPaid()
        val asked = run.includes("F2", "individuals") || run.includes("F2", "abroad")
        val gross = if (asked) run.amountAnswer("F5") else null
        if (asked && gross == null) run.error("answer_missing", "answer:F5")
        val code = codes.fromAnswers()
        if (gross == null || code == null) {
            attachAdvance(advance)
            return
        }
        val coded = codes.of(code)
        add(
            IncomeCategory.FREELANCE,
            listOf("answer:F5"),
            Amounts(gross = gross, expenses = statutory(gross, coded), advance = advance),
            Meta(coded),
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

    // ---- rent from a private person

    private fun rentFromPerson() {
        if (!run.includes("S1", "rent")) return
        when (run.answer("R2")?.toString()) {
            null -> run.error("answer_missing", "answer:R2")
            "individual", "both" -> rentTyped(codes.rentFromPerson())
            else -> Unit
        }
    }

    private fun rentTyped(coded: CodedRate) {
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
                add(IncomeCategory.RENT, refs, Amounts(gross = mine, expenses = statutory(mine, coded), advance = advance), Meta(coded))
            }
        }
    }

    /** Share in percent of a co-owned property, 100 when owned alone; null when co-owned and the share is not given. */
    private fun ownershipShare(): BigDecimal? = if (run.eq("R5", "yes")) run.amountAnswer("R5A") else FULL_SHARE

    companion object {
        private const val EMPLOYER_CERTIFICATE = "sb_45_1"
        private val FULL_SHARE = BigDecimal(100)
    }
}
