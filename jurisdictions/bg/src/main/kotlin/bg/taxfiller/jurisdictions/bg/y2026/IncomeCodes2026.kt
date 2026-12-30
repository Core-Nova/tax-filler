package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.Money
import java.math.BigDecimal

/**
 * The income code of a business or rent income and the statutory expense rate it carries (Appendix 3 and 4 code
 * table, parameters `expense.code.*`). [code] is null when only the group is known: the rate is then the group's and
 * Appendix 3 Part I cannot list the payer. [rent] is true for codes 401 to 403 (Appendix 4).
 */
data class CodedRate(
    val code: String?,
    val rate: BigDecimal,
    val rent: Boolean,
)

/**
 * Finds the income code of a payer's document or of typed income. The document decides where it can: a column of the
 * certificate under чл. 45, ал. 5 (образец № 3), the expense rate of a payment slip (образец № 3а), or the code the
 * person chose on the item. The answers (F1, F1A for farming) decide only within what the document leaves open, so a
 * person with several kinds of work keeps the right rate per document.
 */
class IncomeCodes2026(
    private val run: Run2026,
) {
    private val business = run.params.list("income.codes.business")
    private val rentCodes = run.params.list("income.codes.rent")
    private val part1 = run.params.list("appendix3.part1.codes")

    fun known(code: String?): Boolean = code != null && (code in business || code in rentCodes)

    fun of(code: String): CodedRate = CodedRate(code, run.params.number("expense.code.$code"), code in rentCodes)

    /** The code of rent a private person pays (the questionnaire asks about a property). */
    fun rentFromPerson(): CodedRate = of(run.params.text("income.code.rent"))

    /**
     * The code the answers give for business income when they give exactly one: F1 names one kind of work (F1A for
     * farming). Null when F1 is not answered, names no kind, or names several kinds (multi-choice since 2026.0.10).
     */
    fun fromAnswers(): String? = answeredCodes().singleOrNull()

    /**
     * The codes of every kind of work F1 names (a single option stored before F1 was multi-choice counts as one kind);
     * farming takes its code from F1A (a registered farmer when F1A is not answered, with a warning).
     */
    fun answeredCodes(): List<String> =
        run
            .values("F1")
            .filter { it in KINDS }
            .map { kind -> if (kind == FARMING) farmingCode() else run.params.text("income.code.$kind") }
            .distinct()

    /** True when F1 names more than one kind of work, so typed income cannot take its code from the answers. */
    fun severalKinds(): Boolean = answeredCodes().size > 1

    /** The codes of Appendix 6 (чл. 35, other sources; certificate образец № 4). */
    fun isOther(code: String?): Boolean = code != null && code in run.params.list("income.codes.other")

    /** An Appendix 6 income: no statutory expenses (the taxable income is the gross amount), never rent. */
    fun ofOther(code: String): CodedRate = CodedRate(code, BigDecimal.ZERO, false)

    /** The codes a document stands for when it names only a group: those of the same rate and kind as [coded]. */
    fun group(coded: CodedRate): Set<String> =
        coded.code?.let { setOf(it) }
            ?: (if (coded.rent) rentCodes else business).filter { of(it).rate.compareTo(coded.rate) == 0 }.toSet()

    private fun farmingCode(): String {
        val farming = run.answer("F1A")?.toString()?.takeIf { it in FARMING_KINDS }
        if (farming == null) run.warning("income_code_assumed", "answer:F1")
        return run.params.text("income.code.farming.${farming ?: FARMING_KINDS.first()}")
    }

    /**
     * The code of one column of the certificate (parameters `income.column.*`): the item's choice; else the column's
     * first code when its codes share one rate and none is listed in Appendix 3 Part I; else the answers' code when it
     * belongs to the column; else no code, the rate of the column's first code and the warning `income_code_unknown`.
     */
    fun ofColumn(
        column: String,
        chosen: String?,
        ref: String,
    ): CodedRate {
        val codes = run.params.list("income.column.$column")
        if (chosen != null && chosen in codes) return of(chosen)
        return ofCandidates(codes, ref)
    }

    /**
     * The code of a payment slip from the expense rate of its row 2 ([rate], null when the slip has no row 2) and the code
     * the person chose. A chosen code wins; a rate that differs from the code's is flagged. Null, with an error, when the
     * rate is none of the slip rates and no code is chosen; null without an issue when there is neither.
     */
    fun ofSlip(
        rate: BigDecimal?,
        chosen: String?,
        ref: String,
    ): CodedRate? {
        if (known(chosen)) {
            val coded = of(chosen!!)
            if (rate != null && rate.compareTo(coded.rate) != 0) run.warning("slip_code_rate_mismatch", ref)
            return coded
        }
        if (rate == null) return null
        val codes = (business + rentCodes).filter { run.params.number("expense.code.$it").compareTo(rate) == 0 }
        if (codes.isEmpty()) {
            run.error("slip_expense_rate_unknown", ref)
            return null
        }
        return ofCandidates(codes, ref)
    }

    /**
     * Row 2 of a slip as a rate: the slip rate whose share of [gross] is within the tolerance of [expenses]. Null when
     * none fits (the caller reports it) or the gross is zero.
     */
    fun slipRate(
        gross: BigDecimal,
        expenses: BigDecimal,
    ): BigDecimal? {
        if (gross.signum() == 0) return null
        val tolerance = run.params.number("slip.rate_tolerance")
        return run.params
            .list("slip.expense_rates")
            .map { it.toBigDecimal() }
            .firstOrNull { (Money.percentOf(gross, it) - expenses).abs() <= tolerance }
    }

    private fun ofCandidates(
        codes: List<String>,
        ref: String,
    ): CodedRate {
        val first = of(codes.first())
        val uniform = codes.all { of(it).rate.compareTo(first.rate) == 0 } && codes.none { it in part1 }
        if (uniform) return first
        // several kinds of work: the answers decide only when exactly one of them belongs to this column or rate
        val answered = if (first.rent) emptyList() else answeredCodes().filter { it in codes }
        if (answered.size == 1) return of(answered.single())
        run.warning("income_code_unknown", ref)
        return CodedRate(null, first.rate, first.rent)
    }

    companion object {
        /** Values of F1; each but farming names a parameter `income.code.<value>`. */
        private val KINDS = setOf("civil", "profession", "lawyer", "craft", "royalties", "farming")
        private const val FARMING = "farming"

        /** Values of F1A, the first being the one assumed when it is not answered. */
        private val FARMING_KINDS = listOf("registered", "other", "forest")
    }
}
