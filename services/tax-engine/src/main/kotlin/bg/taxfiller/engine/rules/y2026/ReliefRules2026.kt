package bg.taxfiller.engine.rules.y2026

import bg.taxfiller.engine.rules.Money
import java.math.BigDecimal

/** What a person may claim for one relief: what they paid or are entitled to, and the most the law lets the base fall by. */
data class ReliefClaim(
    val claimed: BigDecimal,
    val cap: BigDecimal,
    val refs: List<String>,
)

/** One relief of the 2026 questionnaire. Rules are listed in [ReliefRules2026]; the order they run in is a parameter. */
interface ReliefRule {
    val key: String

    /** Parameter whose article is shown for this relief. */
    val articleKey: String

    /** True when the answers ask for this relief. May record a warning when an answer is "not sure". */
    fun applies(run: Run2026): Boolean

    /**
     * The claim, or null (with a warning or a missing detail recorded) when it cannot be made. Percentage caps are
     * shares of [totalBase], the sum of the annual tax bases (form row 1, чл. 19 and чл. 22), not of the base left after
     * earlier reliefs; the applier still cuts the allowed amount to what is left of the base.
     */
    fun claim(
        run: Run2026,
        totalBase: BigDecimal,
    ): ReliefClaim?
}

private fun missingDetail(
    run: Run2026,
    detailKey: String,
    answerRef: String,
) {
    run.needDetail(detailKey, listOf(answerRef))
    run.warning("relief_detail_missing", answerRef)
}

/** Fixed amount for a person with a disability decision of 50% or more (questionnaire L3). */
class WorkingCapacityRelief : ReliefRule {
    override val key = "working_capacity"
    override val articleKey = "relief.working_capacity.amount"

    override fun applies(run: Run2026) = run.eq("L3", "yes")

    override fun claim(
        run: Run2026,
        totalBase: BigDecimal,
    ): ReliefClaim {
        val amount = run.params.number(articleKey)
        return ReliefClaim(amount, amount, listOf("answer:L3"))
    }
}

/** An amount the person paid, taken from the case's details, with a cap computed from the total base. */
class PaidAmountRelief(
    override val key: String,
    override val articleKey: String,
    private val answerKey: String,
    private val detailKey: String,
    private val capOf: (Run2026, BigDecimal) -> BigDecimal,
) : ReliefRule {
    override fun applies(run: Run2026) = run.eq(answerKey, "yes")

    override fun claim(
        run: Run2026,
        totalBase: BigDecimal,
    ): ReliefClaim? {
        val paid = run.detail(detailKey)
        if (paid == null) {
            missingDetail(run, detailKey, "answer:$answerKey")
            return null
        }
        return ReliefClaim(paid, capOf(run, totalBase), listOf("answer:$answerKey", "detail:$detailKey"))
    }
}

/**
 * Donations by recipient class, each class capped at its share of the base and all of them at a total share.
 *
 * The amounts come from `donation` documents (one per donation: `recipient_class` low, mid or high, and `amount`),
 * summed per class here, so the app never adds anything up. A case without donation documents may still carry the
 * older per-class totals in the details (`relief.donations.low|mid|high`); documents win when there are any.
 */
class DonationsRelief : ReliefRule {
    override val key = "donations"
    override val articleKey = "relief.donations.cap_percent.total"

    override fun applies(run: Run2026) = run.eq("L6", "yes")

    override fun claim(
        run: Run2026,
        totalBase: BigDecimal,
    ): ReliefClaim? {
        val paid = if (run.itemsOf(DOC_TYPE).isEmpty()) fromDetails(run) else fromItems(run)
        if (paid.isEmpty()) {
            // the missing donation document is listed by the documents rule (required when L6 is yes)
            run.warning("relief_detail_missing", "answer:L6")
            return null
        }
        val perClass =
            paid.entries.sumOf { (c, p) ->
                Money.min(p.first, Money.percentOf(totalBase, run.params.number("relief.donations.cap_percent.$c")))
            }
        val total = Money.percentOf(totalBase, run.params.number("relief.donations.cap_percent.total"))
        return ReliefClaim(
            claimed = paid.values.sumOf { it.first },
            cap = Money.min(perClass, total),
            refs = listOf("answer:L6") + paid.values.flatMap { it.second },
        )
    }

    /** Per class: the amount and the provenance refs of what it was made of. */
    private fun fromDetails(run: Run2026): Map<String, Pair<BigDecimal, List<String>>> =
        CLASSES
            .mapNotNull { c -> run.detail("$DETAIL.$c")?.let { c to (it to listOf("detail:$DETAIL.$c")) } }
            .toMap()

    private fun fromItems(run: Run2026): Map<String, Pair<BigDecimal, List<String>>> {
        val sums = linkedMapOf<String, Pair<BigDecimal, List<String>>>()
        for (item in run.itemsOf(DOC_TYPE)) {
            val fields = ItemFields(run, item)
            val recipientClass = classOf(run, fields) ?: continue
            val amount = fields.takeIf { it.requireAmounts("amount") }?.amount("amount") ?: continue
            val (sum, refs) = sums[recipientClass] ?: (BigDecimal.ZERO to emptyList())
            sums[recipientClass] = (sum + amount) to (refs + fields.ref)
        }
        return CLASSES.filter { it in sums }.associateWith { sums.getValue(it) }
    }

    /** The class of one donation; a value outside low, mid and high is as good as none. */
    private fun classOf(
        run: Run2026,
        fields: ItemFields,
    ): String? {
        val value = fields.requireText("recipient_class")
        if (value != null && value !in CLASSES) run.error("item_field_missing", fields.ref)
        return value?.takeIf { it in CLASSES }
    }

    companion object {
        private const val DETAIL = "relief.donations"
        private const val DOC_TYPE = "donation"
        private val CLASSES = listOf("low", "mid", "high")
    }
}

/** Interest on the first part of a mortgage of a young family's only home (questionnaire L7, L7A). */
class MortgageInterestRelief : ReliefRule {
    override val key = "mortgage_interest"
    override val articleKey = "relief.mortgage.principal_cap"

    override fun applies(run: Run2026): Boolean {
        if (run.eq("L7", "unsure")) run.warning("relief_answer_unsure", "answer:L7")
        if (run.eq("L7", "yes") && run.eq("L7A", "unsure")) run.warning("relief_answer_unsure", "answer:L7A")
        return run.eq("L7", "yes") && run.eq("L7A", "yes")
    }

    override fun claim(
        run: Run2026,
        totalBase: BigDecimal,
    ): ReliefClaim? {
        val interest = run.detail(INTEREST)
        val principal = run.detail(PRINCIPAL)
        if (interest == null || principal == null || principal.signum() == 0) {
            if (interest == null) missingDetail(run, INTEREST, "answer:L7")
            if (principal == null || principal.signum() == 0) missingDetail(run, PRINCIPAL, "answer:L7")
            return null
        }
        val limit = run.params.number(articleKey)
        // interest counts only for the part of the principal up to the limit
        val share = if (principal <= limit) interest else Money.ratio(interest, limit, principal)
        return ReliefClaim(interest, share, listOf("answer:L7", "answer:L7A", "detail:$INTEREST", "detail:$PRINCIPAL"))
    }

    companion object {
        private const val INTEREST = "relief.mortgage.interest"
        private const val PRINCIPAL = "relief.mortgage.principal"
    }
}

/** Whether the person may claim the children reliefs: only one parent does (questionnaire S3, L1). */
internal object ChildGate {
    fun open(run: Run2026): Boolean {
        if (!run.eq("S3", "yes")) return false
        return when (run.answer("L1")?.toString()) {
            "no" -> true
            null -> {
                run.error("answer_missing", "answer:L1")
                false
            }
            "unsure" -> {
                run.warning("relief_answer_unsure", "answer:L1")
                false
            }
            else -> false
        }
    }

    /** A whole number of children of at least one, from the details; null (with a record) when absent or not valid. */
    fun count(
        run: Run2026,
        detailKey: String,
    ): BigDecimal? {
        val n = run.detail(detailKey)
        val whole = n != null && n.signum() > 0 && n.stripTrailingZeros().scale() <= 0
        if (whole) return n
        if (n == null) missingDetail(run, detailKey, "answer:S3") else run.error("invalid_amount", "detail:$detailKey")
        return null
    }
}

/** Fixed amount by number of children: one, two, three or more. */
class ChildrenRelief : ReliefRule {
    override val key = "children"
    override val articleKey = "relief.children.one"

    override fun applies(run: Run2026) = ChildGate.open(run)

    override fun claim(
        run: Run2026,
        totalBase: BigDecimal,
    ): ReliefClaim? {
        val count = ChildGate.count(run, DETAIL) ?: return null
        val tierMax = run.params.number("relief.children.tier_max")
        val amount =
            when {
                count >= tierMax -> run.params.number("relief.children.three_plus")
                count > BigDecimal.ONE -> run.params.number("relief.children.two")
                else -> run.params.number("relief.children.one")
            }
        return ReliefClaim(amount, amount, listOf("answer:S3", "answer:L1", "detail:$DETAIL"))
    }

    companion object {
        private const val DETAIL = "children.count"
    }
}

/** Fixed amount (чл. 22г) for each child with a disability decision of 50% or more; provisional until checked against the budget act. */
class ChildrenDisabledRelief : ReliefRule {
    override val key = "children_disabled"
    override val articleKey = "relief.children_disabled.amount"

    override fun applies(run: Run2026) = run.eq("L2", "yes") && ChildGate.open(run)

    override fun claim(
        run: Run2026,
        totalBase: BigDecimal,
    ): ReliefClaim? {
        val amount = run.params.number(articleKey)
        val count = ChildGate.count(run, DETAIL) ?: return null
        val total = amount.multiply(count)
        return ReliefClaim(total, total, listOf("answer:L2", "answer:L1", "detail:$DETAIL"))
    }

    companion object {
        private const val DETAIL = "children.disabled_count"
    }
}

/**
 * Labour paid for repairing a home (чл. 22е, questionnaire L9, L9A to L9D). The cap is per home and shared by its
 * co-owners, so a person whose co-owner claims too takes only the part named in L9C, never above the cap. The relief
 * is not applied unless the contractor is confirmed to be neither a trader nor a related person (L9D).
 */
class HomeRepairRelief : ReliefRule {
    override val key = "home_repair"
    override val articleKey = "relief.home_repair.cap"

    override fun applies(run: Run2026): Boolean {
        if (!run.eq("L9", "yes")) return false
        return when (run.answer("L9D")?.toString()) {
            "yes" -> true
            null -> {
                run.error("answer_missing", "answer:L9D")
                false
            }
            else -> {
                run.warning("relief_contractor_condition", "answer:L9D")
                false
            }
        }
    }

    override fun claim(
        run: Run2026,
        totalBase: BigDecimal,
    ): ReliefClaim? {
        val paid = run.detail(DETAIL)
        if (paid == null) {
            missingDetail(run, DETAIL, "answer:L9")
            return null
        }
        val cap = capForPerson(run) ?: return null
        return ReliefClaim(paid, cap, listOf("answer:L9", "answer:L9D", "detail:$DETAIL"))
    }

    /** The whole cap, or the person's part of it when a co-owner of the same home claims too; null when an answer is missing. */
    private fun capForPerson(run: Run2026): BigDecimal? {
        val cap = run.params.number(articleKey)
        val shared = coOwnerClaims(run) ?: return null
        if (!shared) return cap
        val part = run.amountAnswer("L9C")
        if (part == null) {
            run.error("answer_missing", "answer:L9C")
            return null
        }
        return Money.min(part, cap)
    }

    /** True when the home is co-owned and another co-owner claims; null (with an error recorded) when an answer is missing. */
    private fun coOwnerClaims(run: Run2026): Boolean? {
        if (run.answer("L9A") == null) return missingAnswer(run, "L9A")
        if (!run.eq("L9A", "yes")) return false
        if (run.answer("L9B") == null) return missingAnswer(run, "L9B")
        return run.eq("L9B", "yes")
    }

    private fun missingAnswer(
        run: Run2026,
        key: String,
    ): Boolean? {
        run.error("answer_missing", "answer:$key")
        return null
    }

    companion object {
        private const val DETAIL = "relief.home_repair"
    }
}

/** The relief rules of 2026, wired once; the order they run in comes from the parameters. */
object ReliefRules2026 {
    fun all(): List<ReliefRule> =
        listOf(
            WorkingCapacityRelief(),
            PaidAmountRelief(
                "voluntary_pension",
                "relief.voluntary_pension.cap_percent",
                "L4",
                "relief.voluntary_pension",
            ) { run, totalBase ->
                Money.percentOf(totalBase, run.params.number("relief.voluntary_pension.cap_percent"))
            },
            PaidAmountRelief(
                "voluntary_insurance",
                "relief.voluntary_insurance.cap_percent",
                "L5",
                "relief.voluntary_insurance",
            ) { run, totalBase ->
                Money.percentOf(totalBase, run.params.number("relief.voluntary_insurance.cap_percent"))
            },
            PaidAmountRelief("pension_service", "relief.pension_service", "L10", "relief.pension_service") { _, totalBase -> totalBase },
            DonationsRelief(),
            MortgageInterestRelief(),
            ChildrenRelief(),
            ChildrenDisabledRelief(),
            HomeRepairRelief(),
        )
}
