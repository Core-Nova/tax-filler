package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.model.Transfer
import bg.taxfiller.jurisdictions.bg.model.TransferKind
import java.math.BigDecimal
import java.time.LocalDate

/**
 * Sales of real estate, Appendix 5 Table 1 (чл. 33, ал. 1 and 7; exemptions чл. 13, ал. 1, т. 1 and т. 26). One deed is
 * one sale: the person's share of the price and of the acquisition cost, the acquisition basis (an inherited or restituted
 * property is exempt; a gift has an acquisition price of 0), and a price paid in instalments over several years (code
 * 502: the year taxes the part of the gain that matches the part of the price received in it).
 */
class PropertySales2026(
    private val run: Run2026,
    private val ledger: SaleLedger2026,
) {
    /** The slots of exemption left in the year: one home, and a number of other properties. */
    private class Slots(
        var home: Int,
        var other: Int,
    )

    /** The person's part of one sale: price and cost after the share, the code, and the part of the price received. */
    private class Deal(
        val price: BigDecimal,
        val cost: BigDecimal,
        val code: String,
        val received: BigDecimal?,
    )

    /** Table 1 columns 6 (expenses) and 9 (taxable income of the year) of one sale. */
    private class Taxed(
        val deduction: BigDecimal,
        val taxable: BigDecimal,
    )

    fun build(items: List<CaseDocumentItem>) {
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
        if (!ledger.currencyFits(f)) return
        val reason = reasonOf(f, single, slots) ?: return
        val exempt = reason != TAXED
        if (!exempt && !requiredAmounts(f)) return
        val deal = dealOf(f) ?: return
        if (!exempt) warnCost(f)
        val taxed = taxedOf(deal, exempt, f.ref)
        val taxable = taxed.taxable
        val id = ledger.nextId()
        ledger.transfers += transfer(id, f.ref, deal, reason.takeIf { exempt }, taxed)
        val article = run.params.article(if (exempt) articleKey(reason) else articleOfTaxed(deal))
        ledger.step("transfer.realestate", id, taxable, article, listOf(f.ref))
        if (!exempt) ledger.incomes += incomeOf(f.ref, deal, taxed)
    }

    /** The statutory deduction and the taxable part of a sale; nothing for an exempt one. */
    private fun taxedOf(
        deal: Deal,
        exempt: Boolean,
        ref: String,
    ): Taxed {
        val gain = deal.price - deal.cost
        val deduction = if (!exempt && gain.signum() > 0) percentOf(gain, "sale.realestate.statutory_deduction") else BigDecimal.ZERO
        val full = if (exempt) BigDecimal.ZERO else (gain - deduction).max(BigDecimal.ZERO)
        val taxable = if (deal.received == null || exempt) full else partReceived(full, deal, ref)
        return Taxed(deduction, taxable)
    }

    /** Code 501: price less cost and expenses. Code 502: the part received, of which what is not taxable counts as expenses. */
    private fun incomeOf(
        ref: String,
        deal: Deal,
        taxed: Taxed,
    ): SaleIncome {
        val received = deal.received ?: return SaleIncome(listOf(ref), deal.price, deal.cost + taxed.deduction)
        return SaleIncome(listOf(ref), received, received - taxed.taxable)
    }

    private fun articleOfTaxed(deal: Deal): String =
        if (deal.received == null) "sale.realestate.statutory_deduction" else "sale.realestate.instalments"

    /** The exemption (using up its slot), [TAXED] when the sale is taxed, or null when the holding period is missing. */
    private fun reasonOf(
        f: ItemFields,
        single: Boolean,
        slots: Slots,
    ): String? {
        if (f.text("acquired_by") in INHERITED) return INHERITED_REASON
        val holding = holdingOf(f, single) ?: return null
        val home = f.optionalFlag("home") ?: (single && answerHome())
        return exemptReason(holding, home, f.flag("land"), slots) ?: TAXED
    }

    /** A taxed sale needs the price, the cost (not for a gift: it is 0) and, in instalments, the part received in the year. */
    private fun requiredAmounts(f: ItemFields): Boolean {
        val keys = mutableListOf("sale_price")
        if (!gift(f)) keys += "acquisition_cost"
        if (instalments(f)) keys += "received_in_year"
        return f.requireAmounts(keys)
    }

    private fun gift(f: ItemFields): Boolean = f.text("acquired_by") == GIFT

    private fun instalments(f: ItemFields): Boolean = f.flag("instalments") || f.text("income_code") == code("realestate_instalments")

    /** Price and cost of the person's share; null when the share cannot be read (an error names the field). */
    private fun dealOf(f: ItemFields): Deal? {
        val share = shareOf(f) ?: return null
        val price = share.of(f.amount("sale_price") ?: BigDecimal.ZERO)
        val cost = if (gift(f)) BigDecimal.ZERO else share.of(f.amount("acquisition_cost") ?: BigDecimal.ZERO)
        val instalments = instalments(f)
        val received = if (instalments) f.amount("received_in_year") ?: BigDecimal.ZERO else null
        return Deal(price, cost, code(if (instalments) "realestate_instalments" else "realestate"), received)
    }

    /** чл. 33, ал. 7: the taxable income of the year is the whole taxable gain times the part of the price received. */
    private fun partReceived(
        full: BigDecimal,
        deal: Deal,
        ref: String,
    ): BigDecimal {
        if (deal.price.signum() == 0) return BigDecimal.ZERO
        val received = deal.received ?: BigDecimal.ZERO
        if (received > deal.price) run.warning("sale_received_above_price", ref)
        val part = received.min(deal.price)
        return Money.round(Money.ratio(full, part, deal.price))
    }

    /** A gift's typed cost is not used (чл. 33, ал. 6, т. 3); a cost from before 1998 must be the CPI-updated one (т. 7). */
    private fun warnCost(f: ItemFields) {
        if (gift(f) && (f.amount("acquisition_cost") ?: BigDecimal.ZERO).signum() > 0) run.warning("sale_gift_cost_zero", f.ref)
        val bought = dateOf(f.text("acquisition_date")) ?: return
        val limit = LocalDate.parse(run.params.text("sale.realestate.cost_index_before"))
        if (!gift(f) && bought.isBefore(limit)) run.warning("sale_cost_before_1998", f.ref)
    }

    /** The person's share of the property: "1/2", "50" or "50%"; the whole when not given; null (an error) when unreadable. */
    private fun shareOf(f: ItemFields): Share? {
        val text = f.text("share") ?: return Share(BigDecimal.ONE, BigDecimal.ONE)
        val share = Share.parse(text)
        if (share == null) run.error("sale_share_invalid", f.ref)
        return share
    }

    private fun percentOf(
        amount: BigDecimal,
        key: String,
    ): BigDecimal = Money.round(Money.percentOf(amount, run.params.number(key)))

    private fun code(name: String): String = run.params.text("sale.code.$name")

    /** How long the property was held: from the item, from its two dates, or from the answer P2 when there is one property. */
    private fun holdingOf(
        f: ItemFields,
        single: Boolean,
    ): String? {
        val own = f.text("holding") ?: holdingFromDates(f)
        if (own != null) return own
        val answered = if (single) run.answer("P2")?.toString() else null
        if (answered == null) {
            if (single) run.error("answer_missing", "answer:P2") else f.requireText("holding")
        }
        return answered
    }

    /** чл. 13, ал. 1, т. 1: "more than" three or five years between the date of acquisition and the date of sale. */
    private fun holdingFromDates(f: ItemFields): String? {
        val bought = dateOf(f.text("acquisition_date")) ?: return null
        val sold = dateOf(f.text("sale_date")) ?: return null
        return when {
            sold.isAfter(bought.plusYears(years("other_years"))) -> OVER_FIVE
            sold.isAfter(bought.plusYears(years("home_years"))) -> "3to5"
            else -> "lt3"
        }
    }

    private fun years(name: String): Long = run.params.number("sale.realestate.exempt.$name").toLong()

    private fun dateOf(text: String?): LocalDate? = text?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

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

    private fun articleKey(reason: String): String =
        if (reason == INHERITED_REASON) "sale.realestate.exempt.inherited" else "sale.realestate.exempt.other_max"

    private fun transfer(
        id: String,
        ref: String,
        deal: Deal,
        reason: String?,
        taxed: Taxed,
    ): Transfer {
        val gain = Money.round(deal.price - deal.cost)
        return Transfer(
            id = id,
            kind = TransferKind.REAL_ESTATE,
            refs = listOf(ref),
            proceeds = Money.round(deal.price),
            cost = Money.round(deal.cost),
            gain = gain,
            exemptGain = ledger.exemptGain(gain, reason),
            exemption = reason,
            code = deal.code,
            statutoryExpenses = Money.round(taxed.deduction),
            received = deal.received?.let { Money.round(it) },
            taxable = Money.round(taxed.taxable),
        )
    }

    companion object {
        private const val TAXED = "taxed"
        private const val INHERITED_REASON = "inherited"
        private const val GIFT = "gift"
        private val INHERITED = setOf("inheritance", "restitution")
        private const val OVER_FIVE = "gt5"
        private val OVER_THREE = setOf("3to5", "gt5")
    }
}

/** A part of a whole as a fraction ([numerator] / [denominator]), between 0 (excluded) and 1. */
class Share(
    private val numerator: BigDecimal,
    private val denominator: BigDecimal,
) {
    /** [amount] times the share, rounded to the cent. */
    fun of(amount: BigDecimal): BigDecimal = Money.round(Money.ratio(amount, numerator, denominator))

    companion object {
        private val FRACTION = Regex("^([0-9]{1,6})\\s*/\\s*([0-9]{1,6})$")
        private val PERCENT = Regex("^([0-9]{1,3}(\\.[0-9]{1,6})?)\\s*%?$")
        private val HUNDRED = BigDecimal(100)

        /** "1/2", "50" or "50%" (percent); null when the text is neither or the share is not above 0 and at most the whole. */
        fun parse(text: String): Share? {
            val clean = text.trim().replace(',', '.')
            val fraction = FRACTION.matchEntire(clean)
            val share =
                when {
                    fraction != null -> fraction.destructured.let { (part, whole) -> Share(part.toBigDecimal(), whole.toBigDecimal()) }
                    PERCENT.matches(clean) -> Share(clean.removeSuffix("%").trim().toBigDecimal(), HUNDRED)
                    else -> return null
                }
            return share.takeIf { it.valid() }
        }
    }

    private fun valid(): Boolean = denominator.signum() > 0 && numerator.signum() > 0 && numerator <= denominator
}
