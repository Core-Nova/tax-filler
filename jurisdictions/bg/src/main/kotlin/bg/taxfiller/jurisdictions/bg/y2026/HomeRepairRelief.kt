package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.Money
import java.math.BigDecimal

/** One condition of чл. 22е, ал. 1 the person confirms by an answer: the values that meet it and the warning when it is not met. */
private class RepairCondition(
    val answerKey: String,
    val meets: Set<String>,
    val warningCode: String,
)

/**
 * Labour paid for improving or repairing one home in Bulgaria (чл. 22е ЗДДФЛ, Appendix 10 Part VIII; questionnaire L9,
 * L9A to L9C, L9E to L9G).
 *
 * The conditions of чл. 22е, ал. 1 the person declares (ал. 5): the work was done by a person or a firm resident in
 * Bulgaria or another EU/EEA state (т. 3, L9E); the home is not included in the enterprise of a person who trades as a
 * trader under the Commercial Act (т. 4, L9F); the person and whoever did the work are not related (т. 6, L9G). A firm
 * may do the work: being a trader is a condition on the home, not on the contractor. The relief is not applied, with
 * a warning naming the answer, while a condition is answered "no", "not sure" or (L9E) "another country"; a missing
 * answer is an error. The earlier L9D ("the contractor is not a trader and not related") is no longer read.
 *
 * The amount: the labour paid by the `home_repair_invoice` documents (Part VIII т. 6, one per document with its number,
 * date, issuer and total), summed here; without such documents the older detail `relief.home_repair`. The cap is per
 * home and shared by its co-owners (ал. 3), so a person whose co-owner claims too takes only the part named in L9C,
 * never above the cap.
 */
class HomeRepairRelief : ReliefRule {
    override val key = "home_repair"
    override val articleKey = "relief.home_repair.cap"

    override fun applies(run: Run2026): Boolean {
        if (!run.eq("L9", "yes")) return false
        // every condition is checked, so the person sees each one that is not met at once
        return CONDITIONS.map { meets(run, it) }.all { it }
    }

    private fun meets(
        run: Run2026,
        condition: RepairCondition,
    ): Boolean {
        val value = run.answer(condition.answerKey)?.toString()
        if (value == null) {
            run.error("answer_missing", "answer:${condition.answerKey}")
            return false
        }
        if (value in condition.meets) return true
        run.warning(condition.warningCode, "answer:${condition.answerKey}")
        return false
    }

    override fun claim(
        run: Run2026,
        totalBase: BigDecimal,
    ): ReliefClaim? {
        val refs = listOf("answer:L9") + CONDITIONS.map { "answer:${it.answerKey}" }
        val paid = if (run.itemsOf(SPEC.docType).isEmpty()) fromDetail(run, refs) else fromDocuments(run, refs)
        paid ?: return null
        val cap = capForPerson(run) ?: return null
        return paid.copy(cap = cap)
    }

    /** The documents' labour paid, with the cap still to set; null when none of them can be read (already reported). */
    private fun fromDocuments(
        run: Run2026,
        refs: List<String>,
    ): ReliefClaim? {
        val read = ReliefDocuments2026.read(run, SPEC)
        if (read.isEmpty()) return null
        return ReliefDocuments2026.claimOf(read, BigDecimal.ZERO, refs)
    }

    /** The older detail; without it the relief waits for a document (the documents rule lists one as required). */
    private fun fromDetail(
        run: Run2026,
        refs: List<String>,
    ): ReliefClaim? {
        val paid = run.detail(DETAIL)
        if (paid == null) {
            if (!run.detailInvalid(DETAIL)) run.warning("relief_detail_missing", "answer:L9")
            return null
        }
        return ReliefClaim(paid, BigDecimal.ZERO, refs + "detail:$DETAIL")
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
        private val CONDITIONS =
            listOf(
                RepairCondition("L9E", setOf("bg", "eu_eea"), "relief_contractor_condition"),
                RepairCondition("L9F", setOf("yes"), "relief_home_business_condition"),
                RepairCondition("L9G", setOf("yes"), "relief_contractor_condition"),
            )
        private val SPEC =
            ReliefDocumentSpec(
                docType = "home_repair_invoice",
                amountKey = "labour_amount",
                wholeKey = "total_amount",
                claimFromWhole = false,
                shownFromWhole = true,
                keys = DocumentKeys(number = "document_number", date = "document_date", issuerEik = "issuer_eik"),
            )
    }
}
