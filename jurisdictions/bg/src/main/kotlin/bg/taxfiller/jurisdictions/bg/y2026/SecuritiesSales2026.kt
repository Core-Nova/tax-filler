package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.model.SecuritiesRow
import bg.taxfiller.jurisdictions.bg.model.SecuritiesTable
import bg.taxfiller.jurisdictions.bg.model.Transfer
import bg.taxfiller.jurisdictions.bg.model.TransferKind
import java.math.BigDecimal

/**
 * Sales of financial assets, Appendix 5 Table 2 (чл. 33, ал. 3 and 4). Each lot is one trade with its gain or loss and
 * the code of its asset kind (508 shares, funds, bonds, derivatives and other financial assets; 5082 crypto; 509
 * foreign currency). The year's gains less the year's losses of all codes together, never below 0, less 10% expenses, is
 * the taxable income. Lots exempt under чл. 13, ал. 1, т. 3 (shares, fund units, rights and government securities traded
 * on a regulated market or a growth market of the EU or EEA, fund redemptions and tender offers: § 1, т. 11 ДР; the growth
 * market for 2025 by § 80 of the act amending ЗДДС, ДВ 104/2020) are reported and stay out of the table. The item's
 * field `regulated_market` and the exemption code of the same name stand for all of them (L3-03).
 */
class SecuritiesSales2026(
    private val run: Run2026,
    private val ledger: SaleLedger2026,
) {
    /** One taxed lot: its ref, code, proceeds and cost, rounded to the cent. */
    private class Lot(
        val ref: String,
        val code: String,
        val proceeds: BigDecimal,
        val cost: BigDecimal,
    ) {
        val gain: BigDecimal get() = proceeds - cost
    }

    fun build(items: List<CaseDocumentItem>): SecuritiesTable? {
        if (items.isEmpty()) {
            run.error("sale_item_missing", "answer:P1")
            return null
        }
        val taxed = items.map { ItemFields(run, it) }.mapNotNull { lot(it) }
        if (taxed.isEmpty()) return null
        val table = table(taxed)
        ledger.incomes += SaleIncome(table.refs, taxed.sumOf { it.proceeds }, taxed.sumOf { it.cost } + table.expenses)
        val article = run.params.article("sale.securities.statutory_deduction")
        ledger.step("transfer.securities", "securities", table.taxable, article, table.refs)
        return table
    }

    /** Rows per code in the order of the form, then rows 4 to 7. */
    private fun table(lots: List<Lot>): SecuritiesTable {
        val rows =
            ORDER.map { code(it) }.mapNotNull { code ->
                val mine = lots.filter { it.code == code }
                if (mine.isEmpty()) return@mapNotNull null
                SecuritiesRow(
                    code = code,
                    proceeds = Money.round(mine.sumOf { it.proceeds }),
                    cost = Money.round(mine.sumOf { it.cost }),
                    gains = Money.round(mine.sumOf { it.gain.max(BigDecimal.ZERO) }),
                    losses = Money.round(mine.sumOf { it.gain.min(BigDecimal.ZERO).negate() }),
                    refs = mine.map { it.ref },
                )
            }
        val gains = rows.sumOf { it.gains }
        val losses = rows.sumOf { it.losses }
        val net = (gains - losses).max(BigDecimal.ZERO)
        val expenses = Money.round(Money.percentOf(net, run.params.number("sale.securities.statutory_deduction")))
        return SecuritiesTable(rows, gains, losses, Money.round(net), expenses, Money.round(net - expenses), lots.map { it.ref })
    }

    /** Records one lot; returns it when it is taxed (exempt and unusable lots return null). */
    private fun lot(f: ItemFields): Lot? {
        if (!ledger.currencyFits(f) || !f.requireAmounts("proceeds", "cost")) return null
        val proceeds = Money.round(f.amount("proceeds") ?: return null)
        val cost = Money.round(f.amount("cost") ?: return null)
        warnYear(f)
        val kind = f.text("asset_kind")
        val code = codeOf(f, kind)
        val regulated = f.flag("regulated_market")
        val exempt = regulated && kind in EXEMPT_KINDS
        if (regulated && !exempt) run.warning("regulated_market_not_exempt", f.ref)
        val reason = if (exempt) "regulated_market" else null
        val id = ledger.nextId()
        val gain = Money.round(proceeds - cost)
        ledger.transfers +=
            Transfer(id, TransferKind.SECURITIES, listOf(f.ref), proceeds, cost, gain, ledger.exemptGain(gain, reason), reason, code)
        if (!exempt) return Lot(f.ref, code, proceeds, cost)
        ledger.step("transfer.securities", id, BigDecimal.ZERO, run.params.article("sale.securities.exemption"), listOf(f.ref))
        return null
    }

    /** The code of the asset kind; without a kind the typed code, else 508. A typed code that differs is a warning. */
    private fun codeOf(
        f: ItemFields,
        kind: String?,
    ): String {
        val fromKind = kind?.let { code(KIND_CODE[it] ?: FINANCIAL) }
        val typed = f.text("income_code")?.takeIf { it in ORDER.map { name -> code(name) } }
        if (fromKind != null && typed != null && typed != fromKind) run.warning("sale_code_mismatch", f.ref)
        return fromKind ?: typed ?: code(FINANCIAL)
    }

    /** The trade date (or the item's year) should fall in the tax year. */
    private fun warnYear(f: ItemFields) {
        f.warnOtherYear()
        val date = f.text("trade_date") ?: return
        if (!date.startsWith("${run.taxYear}-")) run.warning("item_year_mismatch", f.ref)
    }

    private fun code(name: String): String = run.params.text("sale.code.$name")

    companion object {
        private const val FINANCIAL = "financial"

        /** Table 2 rows in the order of the 2025 form: 508, 5082, 509. */
        private val ORDER = listOf(FINANCIAL, "crypto", "forex")
        private val KIND_CODE = mapOf("crypto" to "crypto", "forex" to "forex")

        /** § 1, т. 11, б. "а" ДР: shares, fund units, rights and government securities; no kind = shares (items before DX13). */
        private val EXEMPT_KINDS = setOf(null, "shares", "government_bonds")
    }
}
