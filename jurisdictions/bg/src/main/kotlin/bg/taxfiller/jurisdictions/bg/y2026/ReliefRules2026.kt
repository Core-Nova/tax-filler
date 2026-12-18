package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.model.ReliefDocument
import java.math.BigDecimal

/** What a person may claim for one relief: what they paid or are entitled to, and the most the law lets the base fall by. */
data class ReliefClaim(
    val claimed: BigDecimal,
    val cap: BigDecimal,
    val refs: List<String>,
    /** The documents the claim was made of, for the rows of Appendix 10 that list them; empty when it came from details. */
    val documents: List<ReliefDocument> = emptyList(),
    /** Children reliefs, when this person uses another parent's remainder: the part the other parent used (Part VI row 4). */
    val usedByOther: BigDecimal? = null,
    /** True when what this return cannot use passes to the other parent (чл. 22в, ал. 4; чл. 22г, ал. 4): the first parent. */
    val remainderPasses: Boolean = false,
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

internal fun missingDetail(
    run: Run2026,
    detailKey: String,
    answerRef: String,
) {
    // a detail that is present but not a valid amount was refused as invalid_amount; it is not missing
    if (run.detailInvalid(detailKey)) return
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

/**
 * Interest on the first part of a mortgage of a young family's only home (чл. 22а, questionnaire L7, L7A).
 *
 * The bank's certificate (`mortgage_bank_certificate`, attached to the return, Appendix 10 Part V) states the interest
 * paid in the year on the first part of the principal (EUR 51 129.19, 100 000 лв); when there are such documents their
 * sum is the relief and the details are not read. Without one, the older details (`relief.mortgage.interest` and
 * `relief.mortgage.principal`) still work: the interest is cut in proportion above the principal limit.
 *
 * чл. 22а, ал. 3: the relief is used only when the spouse does not use it for the year (L7B); it is not split between the
 * spouses. "yes" leaves it out (WARNING `relief_spouse_claims`), "not sure" too (`relief_answer_unsure`), no answer is an
 * error. The spouse's names and personal number (Appendix 10 Part V т. 6) stay in filing-service: the engine has the answer only.
 *
 * чл. 22а, ал. 1, т. 3 (Part V т. 5): the mortgaged home is the family's only home in the year. Ownership counts, not use: neither
 * spouse nor a minor child may own another home or a share of one, alone, jointly or in marital community (2026 handbook fiche
 * II.II.6, after ВАС 8612/2011 and 1765/2012). L7C asks exactly that; "yes" (another home) leaves the relief out with WARNING
 * `relief_other_home`, "not sure" `relief_answer_unsure`, no answer is an error. Every condition is checked, so each one not met
 * is reported at once.
 */
class MortgageInterestRelief : ReliefRule {
    override val key = "mortgage_interest"
    override val articleKey = "relief.mortgage.principal_cap"

    override fun applies(run: Run2026): Boolean {
        if (run.eq("L7", "unsure")) run.warning("relief_answer_unsure", "answer:L7")
        if (!run.eq("L7", "yes")) return false
        if (run.eq("L7A", "unsure")) run.warning("relief_answer_unsure", "answer:L7A")
        if (!run.eq("L7A", "yes")) return false
        val onlyHome = onlyHome(run)
        val spouseLeaves = spouseLeavesIt(run)
        return onlyHome && spouseLeaves
    }

    /** True when no one in the family owns another home (L7C "no"); otherwise records why the relief is left out. */
    private fun onlyHome(run: Run2026): Boolean {
        when (run.answer(OTHER_HOME)?.toString()) {
            "no" -> return true
            null -> run.error("answer_missing", "answer:$OTHER_HOME")
            "unsure" -> run.warning("relief_answer_unsure", "answer:$OTHER_HOME")
            else -> run.warning("relief_other_home", "answer:$OTHER_HOME")
        }
        return false
    }

    /** True when the spouse does not use the relief this year (L7B "no"); otherwise records why it is left out. */
    private fun spouseLeavesIt(run: Run2026): Boolean {
        when (run.answer(SPOUSE)?.toString()) {
            "no" -> return true
            null -> run.error("answer_missing", "answer:$SPOUSE")
            "unsure" -> run.warning("relief_answer_unsure", "answer:$SPOUSE")
            else -> run.warning("relief_spouse_claims", "answer:$SPOUSE")
        }
        return false
    }

    override fun claim(
        run: Run2026,
        totalBase: BigDecimal,
    ): ReliefClaim? {
        if (run.itemsOf(SPEC.docType).isNotEmpty()) return fromCertificates(run)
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
        return ReliefClaim(interest, share, ANSWER_REFS + listOf("detail:$INTEREST", "detail:$PRINCIPAL"))
    }

    /** The certificates' interest on the first part of the principal is the relief; null when none of them can be read. */
    private fun fromCertificates(run: Run2026): ReliefClaim? {
        val read = ReliefDocuments2026.read(run, SPEC)
        // an unreadable certificate already raised item_field_missing with its own missing detail
        if (read.isEmpty()) return null
        return ReliefDocuments2026.claimOf(read, read.sumOf { it.counted }, ANSWER_REFS)
    }

    companion object {
        private const val SPOUSE = "L7B"
        private const val OTHER_HOME = "L7C"
        private val ANSWER_REFS = listOf("answer:L7", "answer:L7A", "answer:$OTHER_HOME", "answer:$SPOUSE")
        private const val INTEREST = "relief.mortgage.interest"
        private const val PRINCIPAL = "relief.mortgage.principal"
        private val SPEC =
            ReliefDocumentSpec(
                docType = "mortgage_bank_certificate",
                amountKey = "interest_on_limit",
                wholeKey = "interest_total",
                claimFromWhole = true,
                shownFromWhole = false,
                keys = DocumentKeys(number = "contract_number", date = "contract_date", issuerEik = "bank_eik"),
            )
    }
}

/**
 * Whether the person may claim the children reliefs (questionnaire S3, L1), and how much of them.
 *
 * Only one parent uses a relief for a year, but when it is higher than the sum of that parent's annual tax bases the
 * difference may be used by the other parent in their own return, and together they never use more than the full amount
 * (чл. 22в, ал. 4 and ал. 6, т. 1; чл. 22г, ал. 4; Appendix 10 2025 instructions; forms 2005 and 2006; 2026 handbook fiches
 * II.II.7 and II.II.8). L1 "no": this person is the first parent; what the base cannot take is shown as the remainder.
 * L1 "partly": the other parent used part of it; this person declares the full amount less what the other used (Part VI row 4
 * from L1A, Part VII row 3 from L1B) and the result is never below zero. L1 "yes" (used in full) leaves the reliefs out.
 */
internal object ChildGate {
    private const val PARTLY = "partly"

    fun open(run: Run2026): Boolean {
        if (!run.eq("S3", "yes")) return false
        return when (run.answer("L1")?.toString()) {
            "no", PARTLY -> true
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

    /**
     * The claim for [full], the amount the law gives for the children: all of it for the first parent, whose remainder may
     * pass on; the full amount less what the other parent used (answer [usedKey]) for a parent using a remainder; null with
     * an error when that answer is missing. A used amount above [full] leaves nothing and is reported.
     */
    fun claim(
        run: Run2026,
        full: BigDecimal,
        usedKey: String,
        refs: List<String>,
    ): ReliefClaim? {
        if (!run.eq("L1", PARTLY)) return ReliefClaim(full, full, refs, remainderPasses = true)
        val used = run.amountAnswer(usedKey)
        if (used == null) {
            run.error("answer_missing", "answer:$usedKey")
            return null
        }
        if (used > full) run.warning("relief_used_by_other_above_full", "answer:$usedKey")
        val shown = Money.min(used, full)
        val declared = full - shown
        return ReliefClaim(declared, declared, refs + "answer:$usedKey", usedByOther = shown)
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
        return ChildGate.claim(run, amount, USED_BY_OTHER, listOf("answer:S3", "answer:L1", "detail:$DETAIL"))
    }

    companion object {
        private const val DETAIL = "children.count"
        private const val USED_BY_OTHER = "L1A"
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
        return ChildGate.claim(run, total, USED_BY_OTHER, listOf("answer:L2", "answer:L1", "detail:$DETAIL"))
    }

    companion object {
        private const val DETAIL = "children.disabled_count"
        private const val USED_BY_OTHER = "L1B"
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
