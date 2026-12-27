package bg.taxfiller.engine.rules

import bg.taxfiller.engine.model.PackNote
import bg.taxfiller.engine.model.RuleFinding
import bg.taxfiller.engine.model.RuleSeverity
import bg.taxfiller.jurisdiction.LocalText

/** A check with its text, as a pack writes it. */
data class RuleDef(
    val code: String,
    val severity: RuleSeverity,
    val text: LocalText,
    val legalRef: String? = null,
)

/** Something not confirmed or not checked; [topic] says when it matters, left out always. */
data class NoteDef(
    val key: String,
    val topic: String? = null,
    val text: LocalText,
)

/** The checks, unconfirmed rules and missing checks of one part of a pack (TX13, TX23). */
class RuleBook(
    val rules: List<RuleDef>,
    val verify: List<NoteDef>,
    val notChecked: List<NoteDef>,
) {
    private val byCode = rules.associateBy { it.code }

    /** The finding of rule [code]; an unknown code is a programming error that [problems] finds at start. */
    fun finding(
        code: String,
        ref: String? = null,
        field: String? = null,
    ): RuleFinding {
        val rule = byCode.getValue(code)
        return RuleFinding(code, rule.severity, ref, field, rule.text, rule.legalRef)
    }

    /** The unconfirmed rules that [topics] used, and those that always hold. */
    fun verify(topics: Set<String>): List<PackNote> = of(verify, topics)

    fun notChecked(topics: Set<String>): List<PackNote> = of(notChecked, topics)

    val allVerify: List<PackNote> get() = verify.map { PackNote(it.key, it.text) }

    val allNotChecked: List<PackNote> get() = notChecked.map { PackNote(it.key, it.text) }

    /** Rules the engine may report and the pack has no text for, and keys written twice. */
    fun problems(codes: Set<String>): List<String> =
        (codes - byCode.keys).map { "no text for rule $it" } + repeated("rule", rules.map { it.code }) +
            repeated("note", (verify + notChecked).map { it.key })

    /** Every text with its path, for the language check of the pack (CY19). */
    fun texts(prefix: String): List<Pair<String, LocalText>> =
        rules.map { "$prefix.rules.${it.code}" to it.text } + (verify + notChecked).map { "$prefix.notes.${it.key}" to it.text }

    private fun of(
        notes: List<NoteDef>,
        topics: Set<String>,
    ): List<PackNote> = notes.filter { it.topic == null || it.topic in topics }.map { PackNote(it.key, it.text) }

    /** Shared by the pack checks. */
    companion object {
        /** What stands more than once in [values]. */
        fun repeated(
            what: String,
            values: List<String>,
        ): List<String> =
            values
                .groupingBy { it }
                .eachCount()
                .filterValues { it > 1 }
                .keys
                .map { "$what $it is there twice" }
    }
}
