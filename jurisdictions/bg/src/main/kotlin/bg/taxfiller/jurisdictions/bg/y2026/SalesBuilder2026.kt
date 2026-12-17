package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.model.SecuritiesTable
import bg.taxfiller.jurisdictions.bg.model.Step
import bg.taxfiller.jurisdictions.bg.model.Transfer
import java.math.BigDecimal

/** A taxed part of the sales, ready to become an income of category TRANSFER: what came in and what may be taken off. */
data class SaleIncome(
    val refs: List<String>,
    val gross: BigDecimal,
    val expenses: BigDecimal,
)

/** Every sale for appendix 5, the taxed parts that reach the base, and Table 2 when lots were taxed. */
data class SalesResult(
    val transfers: List<Transfer>,
    val incomes: List<SaleIncome>,
    val securities: SecuritiesTable? = null,
)

/**
 * Sales of real estate (Appendix 5 Table 1, [PropertySales2026]) and of shares, funds, currency and crypto (Table 2,
 * [SecuritiesSales2026]) (H18). Amounts come from confirmed document items, one per property (`notary_deed`) or per lot
 * (`broker_statement`); the answers P1 to P6 say what was sold. Exemptions are those of чл. 13 (skill
 * bg-income-types-and-rates), the numbers and codes come from `parameters.yaml`. What cannot be computed is an issue
 * that names the missing input.
 */
class SalesBuilder2026(
    private val run: Run2026,
) {
    fun build(): SalesResult {
        val properties = run.itemsOf(PROPERTY)
        val lots = run.itemsOf(LOT)
        if (!run.includes("S1", "sale")) {
            (properties + lots).forEach { run.warning("income_item_unused", "item:${it.id}") }
            return SalesResult(emptyList(), emptyList())
        }
        if (run.answer("P1") !is Collection<*>) {
            run.error("answer_missing", "answer:P1")
            return SalesResult(emptyList(), emptyList())
        }
        if (unsupportedKind()) run.error("sales_needs_accountant", "answer:P1")
        val ledger = SaleLedger2026(run)
        if (run.includes("P1", "realestate")) PropertySales2026(run, ledger).build(properties) else unused(properties)
        val table = if (run.includes("P1", "securities")) SecuritiesSales2026(run, ledger).build(lots) else unused(lots)
        return SalesResult(ledger.transfers.toList(), ledger.incomes.toList(), table)
    }

    private fun unused(items: List<CaseDocumentItem>): SecuritiesTable? {
        items.forEach { run.warning("income_item_unused", "item:${it.id}") }
        return null
    }

    /** A vehicle held up to a year and anything else sold is not computed: it needs an amount of gain we do not collect. */
    private fun unsupportedKind(): Boolean = (run.includes("P1", "vehicle") && !run.eq("P6", "yes")) || run.includes("P1", "other")

    companion object {
        private const val PROPERTY = "notary_deed"
        private const val LOT = "broker_statement"
    }
}

/** What the two kinds of sale share: the transfers and incomes made so far, their ids, steps and the currency check. */
class SaleLedger2026(
    private val run: Run2026,
) {
    val transfers = mutableListOf<Transfer>()
    val incomes = mutableListOf<SaleIncome>()

    fun nextId(): String = "tr-${transfers.size + 1}"

    /** Amounts must be in the currency of the year; a conversion at the BNB rate of the sale date is not computed. */
    fun currencyFits(f: ItemFields): Boolean {
        val currency = f.text("currency") ?: return true
        if (currency.equals(run.params.currency, ignoreCase = true)) return true
        run.error("sale_currency_not_converted", f.ref)
        return false
    }

    /** The exempt part of a gain: all of it when there is a reason, else nothing. */
    fun exemptGain(
        gain: BigDecimal,
        reason: String?,
    ): BigDecimal = if (reason == null) Money.zero() else Money.round(gain)

    fun step(
        text: String,
        id: String,
        value: BigDecimal,
        article: String,
        refs: List<String>,
    ) {
        run.steps += Step("transfer.$id", run.messages.step(text), Money.round(value), article, emptyList(), refs)
    }
}
