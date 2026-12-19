package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.LocalText
import java.math.BigDecimal

data class Progress(
    val answered: Int,
    val total: Int,
)

data class BlockState(
    val key: String,
    val title: LocalText,
    /** done | current | todo */
    val state: String,
    /** The guide's intro line for the block, when the rule pack has one. */
    @get:com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    val guide: LocalText? = null,
)

/** Every applicable question of one block, for desktop clients that show a block per page (view=block). */
data class BlockPage(
    val block: String,
    val questions: List<Question>,
)

data class InterviewStep(
    /** The next question to ask, or null when the interview is complete. */
    val question: Question?,
    val done: Boolean,
    /** Key of the last applicable, answered question before [question] (or the last one when done). */
    val previous: String?,
    val progress: Progress,
    val blocks: List<BlockState>,
    /** Stored answers that no longer apply because an earlier answer changed. Keys the pack no longer declares are not listed: they are ignored. */
    val obsolete: List<String>,
    val packVersion: String,
    /** SHA-256 of the rule pack files (H02); null only when the interview runs outside the service. */
    val packChecksum: String? = null,
    val schemaVersion: Int = QUESTION_SCHEMA_VERSION,
    /** True when [question] is the first applicable question of its block: the app shows the block's guide line. */
    val blockStart: Boolean = false,
    /** The end-of-interview screen when no question is shown (the interview is complete) and a rule pack outcome holds; null otherwise. */
    val outcome: Outcome? = null,
    /**
     * Only with [outcome]: the key of the question that decided it, the last answered question the outcome's
     * `when` reads. "Change my answer" on the stop screen goes back to it.
     */
    @get:com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    val outcomeQuestion: String? = null,
    /** Only with `view=block` while a question is shown: all applicable questions of that question's block, in pack order. */
    @get:com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    val page: BlockPage? = null,
)

sealed interface Validation {
    data object Ok : Validation

    data class Invalid(
        val code: String,
    ) : Validation
}

/**
 * Decides what to ask next. A pure function of the rule pack and the answers so far:
 * no state, no clock, the same input always gives the same step.
 */
class Interview(
    private val pack: RulePack,
    /** SHA-256 of the pack files, given by [RulePacks]; null when the interview is used outside the service. */
    private val packChecksum: String? = null,
) {
    fun next(
        answers: Map<String, Any?>,
        at: String? = null,
        view: String? = null,
    ): InterviewStep {
        val (effective, applicable) = walk(answers)
        val obsolete = obsoleteKeys(answers, effective, applicable)
        val firstUnanswered = applicable.firstOrNull { it.key !in effective }
        // `at` revisits an answered question or names the current one; an unknown, non-applicable
        // or not yet reachable key (after the first unanswered question) is ignored
        val next = at?.let { k -> applicable.firstOrNull { it.key == k && isReachable(it, effective, firstUnanswered) } } ?: firstUnanswered
        val before = if (next == null) applicable else applicable.takeWhile { it.key != next.key }
        val previous = before.lastOrNull { it.key in effective }?.key

        val blocks = blockStates(applicable, effective, firstUnanswered)

        val outcome = if (next == null) outcomeFor(effective) else null
        return InterviewStep(
            question = next,
            done = firstUnanswered == null,
            previous = previous,
            progress = Progress(answered = effective.size, total = applicable.size),
            blocks = blocks,
            obsolete = obsolete,
            packVersion = pack.version,
            packChecksum = packChecksum,
            outcome = outcome,
            outcomeQuestion = outcome?.let { decidingQuestion(it, effective) },
            page = if (next != null && view == VIEW_BLOCK) BlockPage(next.block, applicable.filter { it.block == next.block }) else null,
            blockStart = next != null && applicable.first { it.block == next.block }.key == next.key,
        )
    }

    private fun obsoleteKeys(
        answers: Map<String, Any?>,
        effective: Map<String, Any?>,
        applicable: List<Question>,
    ): List<String> =
        answers.keys.filter {
            it !in effective &&
                answers[it] != null &&
                // a key the pack no longer declares (removed question) is ignored, never reported: its answer stays in storage
                pack.question(it)?.let { q -> q !in applicable } ?: false
        }

    private fun blockStates(
        applicable: List<Question>,
        effective: Map<String, Any?>,
        firstUnanswered: Question?,
    ): List<BlockState> =
        pack.blocks
            .filter { b -> applicable.any { it.block == b.key } }
            .map { b ->
                val inBlock = applicable.filter { it.block == b.key }
                val state =
                    when {
                        inBlock.all { it.key in effective } -> "done"
                        firstUnanswered?.block == b.key -> "current"
                        else -> "todo"
                    }
                BlockState(b.key, b.title, state, b.guide)
            }

    /**
     * Walk in order, treating an answer as present only if its question still applies given the
     * answers before it. That way one changed answer retires everything that hung on it.
     */
    private fun walk(answers: Map<String, Any?>): Pair<Map<String, Any?>, List<Question>> {
        val effective = LinkedHashMap<String, Any?>()
        val applicable = mutableListOf<Question>()
        for (q in pack.questions) {
            val applies = q.`when`?.let { Conditions.holds(it, effective) } ?: true
            if (!applies) continue
            applicable += q
            val value = migrated(q, answers[q.key])
            if (value != null && validate(q, value) == Validation.Ok) effective[q.key] = value
        }
        return effective to applicable
    }

    /**
     * A multi-choice answer stored as one option string is read as the list of that option: the question was single
     * choice in an earlier pack (F1 before 2026.0.10, see [PackVersions]). Every other value is read as stored.
     */
    private fun migrated(
        q: Question,
        value: Any?,
    ): Any? = if (q.type == QuestionType.MULTI && value is String) listOf(value) else value

    /** The answers that count: valid, and for a question that still applies. Used by the computation. */
    fun effective(answers: Map<String, Any?>): Map<String, Any?> = walk(answers).first

    /** Questions that apply but have no valid answer, in questionnaire order. Used by the completeness check. */
    fun unanswered(answers: Map<String, Any?>): List<Question> {
        val (effective, applicable) = walk(answers)
        return applicable.filter { it.key !in effective }
    }

    /** A return-needed outcome wins over the others; ties go to file order. */
    private fun outcomeFor(effective: Map<String, Any?>): Outcome? {
        val holding = pack.outcomes.filter { Conditions.holds(it.`when`, effective) }
        return holding.firstOrNull { it.needsReturn } ?: holding.firstOrNull()
    }

    /** The last question, in pack order, that the outcome's condition reads and that has a counting answer. */
    private fun decidingQuestion(
        outcome: Outcome,
        effective: Map<String, Any?>,
    ): String? {
        val read = Conditions.referencedKeys(outcome.`when`).toSet()
        return pack.questions.lastOrNull { it.key in read && it.key in effective }?.key
    }

    private fun isReachable(
        q: Question,
        effective: Map<String, Any?>,
        firstUnanswered: Question?,
    ): Boolean = q.key in effective || q.key == firstUnanswered?.key

    fun validate(
        key: String,
        value: Any?,
    ): Validation {
        val q = pack.question(key) ?: return Validation.Invalid("unknown_question")
        return validate(q, value)
    }

    private fun validate(
        q: Question,
        value: Any?,
    ): Validation {
        if (value == null) return Validation.Invalid("required")
        return when (q.type) {
            QuestionType.SINGLE ->
                if (value is String && q.options.any { it.value == value }) Validation.Ok else Validation.Invalid("not_an_option")

            QuestionType.MULTI -> validateMulti(q, value)

            QuestionType.MONEY, QuestionType.NUMBER, QuestionType.PERCENT -> validateNumber(q, value)

            QuestionType.COUNTRY ->
                if (value is String && COUNTRY.matches(value)) Validation.Ok else Validation.Invalid("not_a_country")

            QuestionType.TEXT -> validateText(q, value)

            QuestionType.DATE -> validateDate(value)
        }
    }

    private fun validateMulti(
        q: Question,
        value: Any,
    ): Validation {
        val list = (value as? Collection<*>)?.map { it?.toString() } ?: return Validation.Invalid("not_a_list")
        val allowed = q.options.associateBy { it.value }
        return when {
            list.isEmpty() -> Validation.Invalid("required")
            list.toSet().size != list.size -> Validation.Invalid("duplicate_option")
            list.any { it !in allowed } -> Validation.Invalid("not_an_option")
            list.size > 1 && list.any { allowed[it]!!.exclusive } -> Validation.Invalid("exclusive_option")
            else -> Validation.Ok
        }
    }

    private fun validateNumber(
        q: Question,
        value: Any,
    ): Validation {
        val n = toDecimal(value) ?: return Validation.Invalid("not_a_number")
        val min = q.min ?: BigDecimal.ZERO
        val max = q.max ?: if (q.type == QuestionType.PERCENT) BigDecimal(100) else BigDecimal("1000000000")
        return when {
            n < min -> Validation.Invalid("too_small")
            n > max -> Validation.Invalid("too_large")
            q.type == QuestionType.MONEY && n.scale() > 2 -> Validation.Invalid("too_many_decimals")
            q.type == QuestionType.NUMBER && n.stripTrailingZeros().scale() > 0 -> Validation.Invalid("not_a_whole_number")
            else -> Validation.Ok
        }
    }

    private fun validateText(
        q: Question,
        value: Any,
    ): Validation {
        val s = (value as? String)?.trim() ?: return Validation.Invalid("not_text")
        return when {
            s.isEmpty() -> Validation.Invalid("required")
            s.length > (q.maxLength ?: 500) -> Validation.Invalid("too_long")
            // control characters have no place in an answer and can break logs and PDFs
            s.any { it.isISOControl() && it != '\n' } -> Validation.Invalid("invalid_characters")
            else -> Validation.Ok
        }
    }

    private fun validateDate(value: Any): Validation {
        val s = value as? String ?: return Validation.Invalid("not_a_date")
        val d =
            if (DATE.matches(s)) runCatching { java.time.LocalDate.parse(s) }.getOrNull() else null
        return when {
            d == null -> Validation.Invalid("not_a_date")
            d.year < 1900 || d.year > 2100 -> Validation.Invalid("out_of_range")
            else -> Validation.Ok
        }
    }

    private fun toDecimal(value: Any?): BigDecimal? =
        when (value) {
            is BigDecimal -> value
            is Int, is Long -> BigDecimal(value.toString())
            // amounts travel as strings so no precision is lost; binary floating point is refused
            is String -> value.takeIf { DECIMAL.matches(it) }?.toBigDecimal()
            else -> null
        }

    companion object {
        /** The only `view` value: one page per block. Anything else is ignored. */
        const val VIEW_BLOCK = "block"
        private val COUNTRY = Regex("^[A-Z]{2}$")
        private val DATE = Regex("^[0-9]{4}-[0-9]{2}-[0-9]{2}$")
        private val DECIMAL = Regex("^[0-9]{1,12}(\\.[0-9]{1,6})?$")
    }
}
