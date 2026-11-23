package bg.taxfiller.filing.model

/**
 * The stop screen the case's interview ended in (rule pack outcome, QX09), saved on the case so the review
 * and the finish screens know without asking the engine. Keys only: the text stays in the rule pack.
 */
data class SavedOutcome(
    /** The outcome's key in the rule pack. */
    val key: String,
    /** `noReturn`, `notCovered` or `handoff`. */
    val reason: String,
    /** The question that decided it ("Change my answer" goes there); null when the engine did not name one. */
    val questionKey: String?,
    /** The rule pack version that produced it. */
    val packVersion: String?,
)
