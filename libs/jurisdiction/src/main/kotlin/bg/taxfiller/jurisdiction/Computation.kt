package bg.taxfiller.jurisdiction

import java.math.BigDecimal
import java.util.Currency

/** How serious an issue is: an [ERROR] stops filing, a [WARNING] is probably wrong but may be filed. */
enum class IssueSeverity { ERROR, WARNING }

/** A problem found in a case, with a stable [code], the refs (question keys, items, steps) it is about and its text. */
data class ComputationIssue(
    val severity: IssueSeverity,
    val code: String,
    val refs: List<String>,
    val text: LocalText,
)

/** What a missing entry asks for: an unanswered question, a required document, or a detail the questionnaire lacks. */
enum class MissingKind { QUESTION, DOCUMENT, DETAIL }

/** One thing the case still needs before it can be filed, with the reason and the refs it is about. */
data class MissingItem(
    val kind: MissingKind,
    val key: String,
    val reason: LocalText,
    val refs: List<String>,
)

/**
 * One line of the explanation: what was computed ([value], in the pack's currency), from which steps ([inputs]), on
 * which provision of the law ([legalRef], null when none applies) and from which answers or items ([refs]).
 */
data class ExplanationStep(
    val id: String,
    val label: LocalText,
    val value: BigDecimal,
    val legalRef: String?,
    val inputs: List<String>,
    val refs: List<String>,
)

/**
 * The headline numbers every country has, in the pack's currency: the [taxableBase], the [taxDue] on it and the
 * [balance] after what was withheld or paid in advance (above 0 still to pay, below 0 refundable).
 */
data class TaxSummary(
    val taxableBase: BigDecimal,
    val taxDue: BigDecimal,
    val balance: BigDecimal,
)

/**
 * The result of one calculation in country-neutral terms.
 *
 * - [currency] comes from the pack header, never from code.
 * - [tree] holds the values the pack's form rows point at (`form.yaml` paths), as nested maps and lists of
 *   [BigDecimal], text, booleans and numbers; the form filler and the filing channel rules read it.
 * - [document] is the adapter's own full result, which the core serialises as the response body and never reads into.
 */
data class Computation(
    val jurisdiction: JurisdictionKey,
    val packVersion: String,
    val packChecksum: String?,
    val currency: Currency,
    val summary: TaxSummary,
    val tree: Map<String, Any?>,
    val steps: List<ExplanationStep>,
    val issues: List<ComputationIssue>,
    /** Keys of provisional rules or parameters the result relied on (`[verify]` items of the pack). */
    val verify: List<String>,
    val document: Any,
)

/** What one calculation produced: the computation and the details it could not find (part of `missing`). */
data class CalculationResult(
    val computation: Computation,
    val missingDetails: List<MissingItem>,
)
