package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.model.Equalisation
import bg.taxfiller.jurisdictions.bg.model.Income
import bg.taxfiller.jurisdictions.bg.model.IncomeCategory
import bg.taxfiller.jurisdictions.bg.model.SecuritiesTable
import bg.taxfiller.jurisdictions.bg.model.Transfer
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

/** What an income of business, rent or other sources carries besides amounts: its code and rate, and the payer of a document. */
private data class Meta(
    val coded: CodedRate? = null,
    val payerEik: String? = null,
    val payerName: String? = null,
)

/**
 * Steps 1 and 3 of the 2026 order: one income per source, statutory expenses from the rate of the income code,
 * contributions paid by the person taken off the base of the category. Business and rent income from payers comes from
 * their documents ([PayerDocuments2026]): one income per certificate column or payment slip, each with its own code.
 * Typed business income per code ([OwnBusinessIncome2026]) and чл. 35 income ([OtherSources2026]) follow; the NRA
 * statement ([NraStatement2026]) comes last and gives only the payers no document covers.
 */
class IncomeBuilder2026(
    private val run: Run2026,
) {
    private val incomes = mutableListOf<Income>()
    private val codes = IncomeCodes2026(run)
    private val nra = NraStatement2026(run, codes)
    private val reliefs = linkedMapOf<String, EmployerRelief>()

    /** What the payers' own documents give, by EIK and code, for the duplicate check of the NRA rows. */
    private val documented = mutableListOf<DocumentedIncome>()

    fun build(): IncomeResult {
        employment()
        payers()
        typedFreelance()
        rentFromPerson()
        otherSources()
        nraFallback()
        val sales = sales()
        return IncomeResult(incomes.toList(), reliefs.toMap(), sales.transfers, securities = sales.securities)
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
                expenseRate = rateText(category, meta.coded),
                payerEik = meta.payerEik,
                payerName = meta.payerName,
            )
    }

    /** The expense rate as text ("25"); none for Appendix 6, which has no statutory expenses. */
    private fun rateText(
        category: IncomeCategory,
        coded: CodedRate?,
    ): String? =
        coded
            ?.takeIf { category != IncomeCategory.OTHER }
            ?.rate
            ?.stripTrailingZeros()
            ?.toPlainString()

    private fun statutory(
        gross: BigDecimal,
        coded: CodedRate,
    ): BigDecimal = Money.round(Money.percentOf(gross, coded.rate))

    /** Notes what a payer's document gives, so the NRA row of the same payer and code is not counted again. */
    private fun document(p: PayerIncome) {
        val eik = p.payerEik ?: return
        documented += DocumentedIncome(eik, codes.group(p.coded), p.gross, p.refs)
    }

    // ---- employment

    /**
     * One income per certificate row ([EmploymentCertificates2026]): gross is column 5 (before contributions), the
     * contributions are columns 6 to 8, so the base is column 5 less them, as row 2 of the certificate and row 6 of
     * Appendix 1 say. The reliefs the employers applied are kept by relief key.
     */
    private fun employment() {
        val items = run.itemsOf(EMPLOYER_CERTIFICATE)
        if (!run.includes("S1", "employed")) {
            items.forEach { run.warning("income_item_unused", "item:${it.id}") }
            return
        }
        if (items.isEmpty() && !nra.has(IncomeCategory.EMPLOYMENT)) run.warning("employment_income_missing", "answer:S1")
        val result = EmploymentCertificates2026(run).build(items)
        result.rows.forEach {
            add(
                IncomeCategory.EMPLOYMENT,
                it.refs,
                Amounts(gross = it.gross, contributions = it.contributions, withheld = it.withheld, basePercent = it.basePercent),
            )
            if (it.eik != null && it.code != null) documented += DocumentedIncome(it.eik, setOf(it.code), it.gross, it.refs)
        }
        reliefs.putAll(result.reliefs)
        val nraEmployment = nra.rows.filter { it.category == IncomeCategory.EMPLOYMENT }.map { it.fields }
        EmployerAnswers2026.check(run, items.map { ItemFields(run, it) } + nraEmployment)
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
        if (paperExpected() && !documents.any() && !otherSourceOfPayerIncome()) run.warning("company_income_missing", "answer:S1")
        documents.read().forEach { countPayer(it, freelance, businessReady) }
    }

    /** One payer document: counted when the answers include its kind, else unused with a warning. */
    private fun countPayer(
        p: PayerIncome,
        freelance: Boolean,
        businessReady: Boolean,
    ) {
        val rent = p.coded.rent
        if (!rent && freelance && !businessReady) return
        val counted = if (rent) run.includes("S1", "rent") else freelance
        if (counted) {
            addPayerIncome(if (rent) IncomeCategory.RENT else IncomeCategory.FREELANCE, p)
        } else {
            p.refs.forEach { run.warning("income_item_unused", it) }
        }
    }

    private fun addPayerIncome(
        category: IncomeCategory,
        p: PayerIncome,
    ) {
        val rent = category == IncomeCategory.RENT
        val amounts =
            Amounts(
                gross = p.gross,
                expenses = statutory(p.gross, p.coded),
                contributions = if (rent) BigDecimal.ZERO else p.contributions,
                withheld = p.withheld,
            )
        add(category, p.refs, amounts, Meta(p.coded, p.payerEik, p.payerName))
        document(p)
    }

    /** Companies pay business income (F2) or rent (R2): a payer document is expected. */
    private fun paperExpected(): Boolean =
        (run.includes("S1", "freelance") && run.includes("F2", "companies")) ||
            (run.includes("S1", "rent") && (run.eq("R2", "company") || run.eq("R2", "both")))

    /** Typed business entries or NRA rows of business or rent stand in for the payers' documents. */
    private fun otherSourceOfPayerIncome(): Boolean =
        run.itemsOf(OwnBusinessIncome2026.TYPE).isNotEmpty() || nra.has(IncomeCategory.FREELANCE) || nra.has(IncomeCategory.RENT)

    /** F1 (the kind of work) and F2 (who paid) are needed for business income; an error names the first missing. */
    private fun businessAnswered(): Boolean {
        val missing = listOf("F1", "F2").firstOrNull { run.answer(it) == null } ?: return true
        run.error("answer_missing", "answer:$missing")
        return false
    }

    // ---- freelance income without a payer document

    /**
     * Typed business income: the entries per code ([OwnBusinessIncome2026]) when there are any, else F5 (money from
     * private people and clients abroad) with the code of F1. The person's advance tax goes on the typed income.
     */
    private fun typedFreelance() {
        val own = OwnBusinessIncome2026(run, codes)
        if (!run.includes("S1", "freelance")) {
            own.items.forEach { run.warning("income_item_unused", it.ref) }
            return
        }
        val entries = own.read()
        entries.forEach { addPayerIncome(IncomeCategory.FREELANCE, it) }
        if (entries.isNotEmpty()) own.checkAgainstF5(entries)
        if (run.answer("F1") == null || run.answer("F2") == null) return
        val advance = advanceTaxPaid()
        val typed = if (entries.isEmpty()) answeredIncome(advance) else false
        if (!typed) attachAdvance(advance)
    }

    /** F5 as one income with the code of F1; false when it is not asked, missing, or F1 names several kinds. */
    private fun answeredIncome(advance: BigDecimal): Boolean {
        val asked = run.includes("F2", "individuals") || run.includes("F2", "abroad")
        val gross = if (asked) run.amountAnswer("F5") else null
        if (asked && gross == null) run.error("answer_missing", "answer:F5")
        if (gross != null && codes.severalKinds()) {
            run.error("income_kinds_need_split", "answer:F5", "answer:F1")
            return false
        }
        val code = codes.fromAnswers()
        if (gross == null || code == null) return false
        val coded = codes.of(code)
        add(
            IncomeCategory.FREELANCE,
            listOf("answer:F5"),
            Amounts(gross = gross, expenses = statutory(gross, coded), advance = advance),
            Meta(coded),
        )
        return true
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

    /** Advance tax with no F5 income goes on the first freelance income, else it cannot be used. */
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

    // ---- other sources (чл. 35, Appendix 6)

    private fun otherSources() {
        val sources = OtherSources2026(run, codes)
        if (!run.includes("S1", OTHER_SOURCES)) {
            sources.refs().forEach { run.warning("income_item_unused", it) }
            return
        }
        if (run.includes("O1", "unsure")) run.warning("other_income_kind_unsure", "answer:O1")
        if (!sources.any() && !nra.has(IncomeCategory.OTHER)) run.warning("other_income_missing", "answer:S1")
        sources.read().forEach { addOther(it) }
    }

    /** An Appendix 6 income: the taxable income is the gross amount, no expenses or contributions. */
    private fun addOther(p: PayerIncome) {
        add(IncomeCategory.OTHER, p.refs, Amounts(gross = p.gross, withheld = p.withheld), Meta(p.coded, p.payerEik, p.payerName))
        document(p)
    }

    // ---- the NRA statement: the payers no document covers

    private fun nraFallback() {
        nra.fallback(documented).forEach { row ->
            if (!counted(row.category)) {
                run.warning("income_item_unused", row.fields.ref)
                return@forEach
            }
            when (row.category) {
                IncomeCategory.EMPLOYMENT -> nraEmployment(row)
                IncomeCategory.OTHER -> addOther(nraPayer(row, codes.ofOther(row.code)))
                else -> addPayerIncome(row.category, nraPayer(row, codes.of(row.code)))
            }
        }
    }

    private fun nraPayer(
        row: NraRow,
        coded: CodedRate,
    ) = PayerIncome(listOf(row.fields.ref), coded, row.gross, row.contributions, row.withheld, row.eik, row.fields.text("payer_name"))

    /** An employer row: like a certificate row (column 5, contributions, the tax withheld), with the reliefs it applied. */
    private fun nraEmployment(row: NraRow) {
        val basePercent = EmploymentCertificates2026(run).basePercent(row.code)
        add(
            IncomeCategory.EMPLOYMENT,
            listOf(row.fields.ref),
            Amounts(gross = row.gross, contributions = row.contributions, withheld = row.withheld, basePercent = basePercent),
        )
        EmploymentCertificates2026.noteReliefs(reliefs, row.fields)
    }

    /** An income of the category counts only when the answers include its kind (S1). */
    private fun counted(category: IncomeCategory): Boolean =
        when (category) {
            IncomeCategory.EMPLOYMENT -> run.includes("S1", "employed")
            IncomeCategory.FREELANCE -> run.includes("S1", "freelance")
            IncomeCategory.RENT -> run.includes("S1", "rent")
            IncomeCategory.OTHER -> run.includes("S1", OTHER_SOURCES)
            IncomeCategory.TRANSFER -> false
        }

    companion object {
        private const val EMPLOYER_CERTIFICATE = "sb_45_1"
        private const val OTHER_SOURCES = "other_sources"
        private val FULL_SHARE = BigDecimal(100)
    }
}
