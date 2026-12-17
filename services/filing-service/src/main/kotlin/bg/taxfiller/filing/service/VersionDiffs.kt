package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.AnswerDiff
import bg.taxfiller.filing.model.CaseHistoryEvent
import bg.taxfiller.filing.model.ChangeType
import bg.taxfiller.filing.model.FormRowDiff
import bg.taxfiller.filing.model.HistoryKind
import com.fasterxml.jackson.databind.JsonNode

/**
 * Rebuilds the answers of a case version from its history and compares two versions (PV19). Pure: no storage, no
 * clock, so the rules are tested without a database.
 */
object VersionDiffs {
    /**
     * The answers in force at [version]: every answer entry up to and including that version replayed in order. An
     * `answer_set` puts the value; `answer_obsoleted` and `answer_cleared` take the answer out (an obsolete answer is
     * not in force, PV17).
     */
    fun answersAt(
        events: List<CaseHistoryEvent>,
        version: Int,
    ): Map<String, JsonNode> {
        val answers = linkedMapOf<String, JsonNode>()
        events
            .asSequence()
            .filter { it.caseVersion != null && it.caseVersion <= version && it.subject != null }
            .forEach { apply(answers, it) }
        return answers
    }

    private fun apply(
        answers: MutableMap<String, JsonNode>,
        event: CaseHistoryEvent,
    ) {
        val key = event.subject ?: return
        when (event.kind) {
            HistoryKind.ANSWER_SET -> event.new?.let { answers[key] = it }
            HistoryKind.ANSWER_OBSOLETED, HistoryKind.ANSWER_CLEARED -> answers.remove(key)
            else -> Unit
        }
    }

    /** What differs from [before] to [after], by question key in alphabetical order. */
    fun answerDiff(
        before: Map<String, JsonNode>,
        after: Map<String, JsonNode>,
    ): List<AnswerDiff> =
        (before.keys + after.keys).sorted().mapNotNull { key ->
            val old = before[key]
            val new = after[key]
            when {
                old == null && new != null -> AnswerDiff(key, ChangeType.ADDED, null, new)
                old != null && new == null -> AnswerDiff(key, ChangeType.REMOVED, old, null)
                old != null && new != null && old != new -> AnswerDiff(key, ChangeType.CHANGED, old, new)
                else -> null
            }
        }

    /**
     * The form rows (`formRows` of the engine's result) whose value differs, in the order of the later result, then
     * rows only the earlier one had. Amounts are compared as decimals, so `10.0` and `10.00` are the same.
     */
    fun formRowDiff(
        before: JsonNode,
        after: JsonNode,
    ): List<FormRowDiff> {
        val old = rowsOf(before)
        val new = rowsOf(after)
        val codes = new.keys + old.keys.filter { it !in new }
        return codes.mapNotNull { code -> rowDiff(code, old[code], new[code]) }
    }

    private fun rowDiff(
        code: String,
        old: JsonNode?,
        new: JsonNode?,
    ): FormRowDiff? {
        val label = (new ?: old)?.get("label")
        val before = old?.let(::valueOf)
        val after = new?.let(::valueOf)
        return when {
            old == null -> FormRowDiff(code, label, ChangeType.ADDED, null, after)
            new == null -> FormRowDiff(code, label, ChangeType.REMOVED, before, null)
            sameAmount(before, after) -> null
            else -> FormRowDiff(code, label, ChangeType.CHANGED, before, after)
        }
    }

    private fun rowsOf(result: JsonNode): Map<String, JsonNode> {
        val rows = linkedMapOf<String, JsonNode>()
        result["formRows"]?.forEach { row -> row["code"]?.asText()?.let { rows.putIfAbsent(it, row) } }
        return rows
    }

    private fun valueOf(row: JsonNode): String? = row["value"]?.takeIf { !it.isNull }?.asText()

    private fun sameAmount(
        a: String?,
        b: String?,
    ): Boolean {
        if (a == b) return true
        val x = a?.toBigDecimalOrNull() ?: return false
        val y = b?.toBigDecimalOrNull() ?: return false
        return x.compareTo(y) == 0
    }
}
