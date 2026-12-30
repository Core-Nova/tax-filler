package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CorporateAdjustment
import bg.taxfiller.engine.model.CorporateDifference
import bg.taxfiller.engine.model.CorporateDifferenceKind
import bg.taxfiller.engine.model.CorporateDirection
import bg.taxfiller.engine.model.CorporateDonation
import bg.taxfiller.engine.model.CorporateInterest
import bg.taxfiller.engine.model.CorporateLine
import bg.taxfiller.engine.model.CorporateOpenDifference
import bg.taxfiller.engine.model.CorporateSection
import bg.taxfiller.engine.model.RuleFinding
import java.math.BigDecimal

/** The tax adjustments (TX13): those a person entered, donations over their limits, thin capitalisation, and the register. */
class CorporateAdjustments(
    private val pack: CorporatePack,
    private val paper: CorporatePaper,
) {
    /** The entered adjustments; the codes and directions are known to be allowed. */
    fun entered(adjustments: List<CorporateAdjustment>): CorporatePart {
        val lines =
            adjustments.map {
                val figure = CorporateFigure(it.amount, ref = it.ref, entered = true)
                paper.adjustment(requireNotNull(pack.adjustment(it.code)), it.direction, figure)
            }
        val hidden =
            adjustments.filter { it.code == CorporateComputedAdjustments.HIDDEN_DISTRIBUTION && it.amount.signum() > 0 }.map {
                pack.book.finding(CorporateRules.HIDDEN_DISTRIBUTION, it.ref ?: it.code)
            }
        return CorporatePart(lines, hidden)
    }

    /** What the limits leave of the donations; without a profit nothing is recognised. */
    fun donations(
        donations: List<CorporateDonation>,
        accountingProfit: BigDecimal,
    ): CorporatePart {
        val rules = pack.main.donations
        val given = donations.fold(Amounts.NONE) { sum, d -> sum + d.amount }
        val recognised =
            donations.groupBy { it.kind }.entries.fold(Amounts.NONE) { sum, (kind, own) ->
                val cap = pack.donation(kind)?.capPercent ?: BigDecimal.ZERO
                sum + own.fold(Amounts.NONE) { s, d -> s + d.amount }.min(share(accountingProfit, cap))
            }
        val refused = given - recognised.min(share(accountingProfit, rules.totalCapPercent))
        if (refused.signum() == 0) return CorporatePart()
        val def = requireNotNull(pack.adjustment(CorporateComputedAdjustments.DONATIONS))
        val line = paper.adjustment(def, CorporateDirection.INCREASE, CorporateFigure(refused, source = given))
        return CorporatePart(listOf(line), listOf(pack.book.finding(CorporateRules.DONATION_NOT_RECOGNISED, field = "donations")))
    }

    /**
     * Interest that is not recognised because the company lives on loans; not when the debt is small beside the equity. The interest is the
     * regulated one, the result it is measured against is the one before all interest (ЗКПО чл. 43, ал. 1 and 4).
     */
    fun thinCapitalisation(
        interest: CorporateInterest,
        accountingResult: BigDecimal,
    ): CorporatePart {
        val rules = pack.main.interest
        val net = interest.expense - interest.income
        val borrowing = (interest.allExpense ?: interest.expense) - interest.income
        val beforeInterest = (accountingResult + borrowing).max(Amounts.NONE)
        val refused = (net - share(beforeInterest, rules.resultPercent)).max(Amounts.NONE)
        val debt = interest.averageDebt
        val equity = interest.averageEquity
        val ratioKnown = debt != null && equity != null
        val small = debt != null && equity != null && debt <= equity.max(BigDecimal.ZERO).multiply(rules.debtToEquity)
        val amount = if (small) Amounts.NONE else refused
        val findings =
            listOfNotNull(
                pack.book.finding(CorporateRules.THIN_CAP_UNPROVEN, field = "interest").takeIf { !ratioKnown && amount.signum() > 0 },
                pack.book.finding(CorporateRules.INTEREST_LIMIT, field = "interest").takeIf { borrowing > rules.limitNetCost },
                pack.book
                    .finding(CorporateRules.INTEREST_TOTAL_MISSING, field = "interest")
                    .takeIf { interest.allExpense == null && amount.signum() > 0 },
            )
        val def = requireNotNull(pack.adjustment(CorporateComputedAdjustments.THIN_CAPITALISATION))
        val lines =
            listOf(paper.adjustment(def, CorporateDirection.INCREASE, CorporateFigure(amount, source = net)))
                .filter { it.amount.signum() > 0 }
        return CorporatePart(lines, findings, setOf(CorporateTopics.THIN_CAPITALISATION))
    }

    /** The register of temporary differences: what was open, what [lines] add and what they take back. */
    fun register(
        open: List<CorporateOpenDifference>,
        lines: List<CorporateLine>,
    ): List<CorporateDifference> =
        pack.parts.adjustments.adjustments.filter { it.kind == CorporateDifferenceKind.TEMPORARY }.mapNotNull { def ->
            val opening = open.filter { it.code == def.code }.fold(Amounts.NONE) { sum, o -> sum + o.amount }
            val own = CorporatePart(lines.filter { it.key == def.code })
            val added = own.total(CorporateSection.INCREASES)
            val reversed = own.total(CorporateSection.DECREASES)
            CorporateDifference(def.code, def.name, opening, added, reversed, opening + added - reversed)
                .takeIf { listOf(opening, added, reversed).any { it.signum() != 0 } }
        }

    fun registerFindings(register: List<CorporateDifference>): List<RuleFinding> =
        register.filter { it.closing.signum() < 0 }.map { pack.book.finding(CorporateRules.DIFFERENCE_OVERDRAWN, it.code) }

    private fun share(
        base: BigDecimal,
        percent: BigDecimal,
    ): BigDecimal = Amounts.round(Amounts.percentOf(base, percent))
}
