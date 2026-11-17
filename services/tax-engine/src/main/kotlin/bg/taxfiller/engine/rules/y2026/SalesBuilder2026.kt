package bg.taxfiller.engine.rules.y2026

import bg.taxfiller.engine.model.CaseItem
import bg.taxfiller.engine.model.Step
import bg.taxfiller.engine.model.Transfer
import bg.taxfiller.engine.model.TransferKind
import bg.taxfiller.engine.rules.Money
import java.math.BigDecimal

/** A taxed part of the sales, ready to become an income of category TRANSFER: what came in and what may be taken off. */
data class SaleIncome(
    val refs: List<String>,
    val gross: BigDecimal,
    val expenses: BigDecimal,
)

/** Every sale for appendix 5 and the taxed parts that reach the base. */
data class SalesResult(
    val transfers: List<Transfer>,
    val incomes: List<SaleIncome>,
)

/**
 * Sales of real estate and of shares, funds and crypto (H18). Amounts come from confirmed document items, one per
 * property (`notary_deed`) or per lot (`broker_statement`); the answers P1 to P6 say what was sold and, for a single
 * property, how long it was held. Exemptions are the ones of the skill bg-income-types-and-rates (чл. 13), the
 * numbers come from `parameters.yaml`. What cannot be computed is an issue that names the missing input.
 */
class SalesBuilder2026(
    private val run: Run2026,
) {
    private val transfers = mutableListOf<Transfer>()
    private val incomes = mutableListOf<SaleIncome>()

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
        if (run.includes("P1", "realestate")) realEstate(properties) else unused(properties)
        if (run.includes("P1", "securities")) securities(lots) else unused(lots)
        return SalesResult(transfers.toList(), incomes.toList())
    }

    private fun unused(items: List<CaseItem>) = items.forEach { run.warning("income_item_unused", "item:${it.id}") }

    /** A vehicle held up to a year and anything else sold is not computed: it needs an amount of gain we do not collect. */
    private fun unsupportedKind(): Boolean = (run.includes("P1", "vehicle") && !run.eq("P6", "yes")) || run.includes("P1", "other")

    private fun nextId(): String = "tr-${transfers.size + 1}"

    private fun currencyFits(f: ItemFields): Boolean {
        val currency = f.text("currency") ?: return true
        if (currency.equals(run.params.currency, ignoreCase = true)) return true
        run.error("sale_currency_not_converted", f.ref)
        return false
    }

    // ---- real estate

    /** The slots of exemption left in the year: one home, and a number of other properties. */
    private class Slots(
        var home: Int,
        var other: Int,
    )

    private fun realEstate(items: List<CaseItem>) {
        val single = items.size <= 1
        val slots = Slots(homeSlots(), run.params.number("sale.realestate.exempt.other_max").toInt())
        if (items.isEmpty()) {
            // nothing to report: a taxed property without its deed cannot be computed, an exempt one costs nothing
            val holding = run.answer("P2")?.toString()
            if (holding == null) {
                run.error("answer_missing", "answer:P2")
            } else if (exemptReason(holding, answerHome(), false, slots) == null) {
                run.error("sale_item_missing", "answer:P1")
            }
            return
        }
        items.forEach { property(ItemFields(run, it), single, slots) }
    }

    /** Another home sold this year (P3A "no") has already used the home exemption. */
    private fun homeSlots(): Int {
        val max = run.params.number("sale.realestate.exempt.home_max").toInt()
        return if (run.eq("P3A", "no")) (max - 1).coerceAtLeast(0) else max
    }

    private fun answerHome(): Boolean = run.eq("P3", "yes")

    private fun property(
        f: ItemFields,
        single: Boolean,
        slots: Slots,
    ) {
        if (!currencyFits(f)) return
        val holding = holdingOf(f, single) ?: return
        val home = f.optionalFlag("home") ?: (single && answerHome())
        val reason = exemptReason(holding, home, f.flag("land"), slots)
        if (reason == null && !f.requireAmounts("sale_price", "acquisition_cost")) return
        val price = f.amount("sale_price") ?: BigDecimal.ZERO
        val cost = f.amount("acquisition_cost") ?: BigDecimal.ZERO
        val gain = price - cost
        val deduction = if (reason == null && gain.signum() > 0) statutoryDeduction(gain) else BigDecimal.ZERO
        val id = nextId()
        val key = "sale.realestate.statutory_deduction"
        transfers += transfer(id, Sale(TransferKind.REAL_ESTATE, f.ref, price, cost), reason)
        val taxed = if (reason == null) (gain - deduction).max(BigDecimal.ZERO) else BigDecimal.ZERO
        val article = if (reason == null) run.params.article(key) else run.params.article("sale.realestate.exempt.other_max")
        run.steps += step("transfer.realestate", id, taxed, article, listOf(f.ref))
        if (reason == null) incomes += SaleIncome(listOf(f.ref), price, cost + deduction)
    }

    private fun statutoryDeduction(gain: BigDecimal): BigDecimal =
        Money.round(Money.percentOf(gain, run.params.number("sale.realestate.statutory_deduction")))

    /** How long the property was held: from the item, or from the answer P2 when there is one property. */
    private fun holdingOf(
        f: ItemFields,
        single: Boolean,
    ): String? {
        val own = f.text("holding")
        if (own != null) return own
        val answered = if (single) run.answer("P2")?.toString() else null
        if (answered == null) {
            if (single) run.error("answer_missing", "answer:P2") else f.requireText("holding")
        }
        return answered
    }

    /** The code of the exemption that applies (and uses up its slot), or null when the sale is taxed. */
    private fun exemptReason(
        holding: String,
        home: Boolean,
        land: Boolean,
        slots: Slots,
    ): String? =
        when {
            holding == OVER_FIVE && land -> "land_over_5y"
            home && holding in OVER_THREE && slots.home > 0 -> "home_over_3y".also { slots.home-- }
            holding == OVER_FIVE && slots.other > 0 -> "property_over_5y".also { slots.other-- }
            else -> null
        }

    // ---- shares, funds, crypto

    private fun securities(items: List<CaseItem>) {
        if (items.isEmpty()) {
            run.error("sale_item_missing", "answer:P1")
            return
        }
        val taxed = items.map { ItemFields(run, it) }.mapNotNull { lot(it) }
        if (taxed.isEmpty()) return
        val proceeds = taxed.sumOf { it.second }
        val cost = taxed.sumOf { it.third }
        val refs = taxed.map { it.first }
        incomes += SaleIncome(refs, proceeds, cost)
        val net = (proceeds - cost).max(BigDecimal.ZERO)
        run.params.text("sale.securities.offset") // reading it records the provisional rule in `verify`
        run.steps += step("transfer.securities", "securities", net, run.params.article("sale.securities.offset"), refs)
    }

    /** Records one lot; returns its ref, proceeds and cost when it is taxed (exempt and unusable lots return null). */
    private fun lot(f: ItemFields): Triple<String, BigDecimal, BigDecimal>? {
        if (!currencyFits(f) || !f.requireAmounts("proceeds", "cost")) return null
        val proceeds = f.amount("proceeds") ?: return null
        val cost = f.amount("cost") ?: return null
        val exempt = f.flag("regulated_market")
        val reason = if (exempt) "regulated_market" else null
        transfers += transfer(nextId(), Sale(TransferKind.SECURITIES, f.ref, proceeds, cost), reason)
        if (exempt) {
            run.steps +=
                step(
                    "transfer.securities",
                    transfers.last().id,
                    BigDecimal.ZERO,
                    run.params.article("sale.securities.exemption"),
                    listOf(f.ref),
                )
        }
        return if (exempt) null else Triple(f.ref, proceeds, cost)
    }

    /** One sale as the documents give it. */
    private class Sale(
        val kind: TransferKind,
        val ref: String,
        val proceeds: BigDecimal,
        val cost: BigDecimal,
    )

    private fun transfer(
        id: String,
        sale: Sale,
        reason: String?,
    ): Transfer {
        val gain = Money.round(sale.proceeds - sale.cost)
        return Transfer(
            id = id,
            kind = sale.kind,
            refs = listOf(sale.ref),
            proceeds = Money.round(sale.proceeds),
            cost = Money.round(sale.cost),
            gain = gain,
            exemptGain = if (reason == null) Money.zero() else gain,
            exemption = reason,
        )
    }

    private fun step(
        text: String,
        id: String,
        value: BigDecimal,
        article: String,
        refs: List<String>,
    ) = Step("transfer.$id", Messages2026.step(text), Money.round(value), article, emptyList(), refs)

    companion object {
        private const val PROPERTY = "notary_deed"
        private const val LOT = "broker_statement"
        private const val OVER_FIVE = "gt5"
        private val OVER_THREE = setOf("3to5", "gt5")
    }
}
