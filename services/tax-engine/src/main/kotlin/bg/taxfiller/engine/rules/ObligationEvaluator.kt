package bg.taxfiller.engine.rules

import java.time.LocalDate

/** The answers of one request: [choices] by question (a yes, one option or several) and [dates]. Nothing is kept. */
data class ProfileAnswers(
    val choices: Map<String, Set<String>>,
    val dates: Map<String, LocalDate>,
)

/** A document of an obligation that applies; not [certain] while an open question decides whether it is needed. */
data class AppliedDocument(
    val type: String,
    val certain: Boolean,
)

/** An obligation that applies, with the reasons that hold and its documents; [optional]: a choice, not a duty. */
data class AppliedObligation(
    val obligation: PersonObligation,
    val reasons: List<ObligationReason>,
    val documents: List<AppliedDocument>,
    val optional: Boolean,
)

/** An obligation the answers do not settle yet, with the questions to answer. */
data class UndecidedObligation(
    val obligation: PersonObligation,
    val missing: List<String>,
)

/** What the answers give: the obligations that apply, those still open and the hints. */
data class ObligationResult(
    val applies: List<AppliedObligation>,
    val undecided: List<UndecidedObligation>,
    val hints: List<ObligationHint>,
)

/**
 * Applies an [ObligationPack] to answers with three values: true, false and null for "not known yet". An unanswered
 * question never becomes a "no": the obligation it decides is undecided and names the question.
 */
class ObligationEvaluator(
    private val pack: ObligationPack,
    private val taxYear: Int,
    private val answers: ProfileAnswers,
) {
    private val groups = pack.groups.associateBy { it.key }

    fun evaluate(): ObligationResult {
        val states = mutableMapOf<String, Boolean?>()
        val applies = mutableListOf<AppliedObligation>()
        val undecided = mutableListOf<UndecidedObligation>()
        pack.obligations.forEach { o ->
            val state = stateOf(o, states)
            states[o.key] = state
            if (state == true) {
                val optional = o.optional || (o.optionalWhen.isNotEmpty() && all(o.optionalWhen) == true)
                applies += AppliedObligation(o, o.because.filter { all(it.`when`) == true }, documentsOf(o), optional)
            }
            if (state == null) undecided += UndecidedObligation(o, missingOf(o))
        }
        return ObligationResult(applies, undecided, pack.hints.filter { all(it.`when`) == true })
    }

    /** Whether all of [conditions] hold; null when that is not known. */
    fun all(conditions: List<AnswerCondition>): Boolean? = and(conditions.map(::holds))

    /** Without the documents the answers rule out. */
    private fun documentsOf(o: PersonObligation): List<AppliedDocument> =
        o.documents.mapNotNull { d ->
            val needed = if (d.`when`.isEmpty()) true else all(d.`when`)
            if (needed == false) null else AppliedDocument(d.type, needed == true)
        }

    private fun stateOf(
        o: PersonObligation,
        states: Map<String, Boolean?>,
    ): Boolean? {
        val reason = or(o.because.map { all(it.`when`) })
        val allowed = if (o.unless.isEmpty()) true else all(o.unless)?.not()
        val alongside = if (o.alongside == null) true else states[o.alongside]
        return and(listOf(reason, allowed, alongside))
    }

    private fun holds(c: AnswerCondition): Boolean? =
        when {
            c.group != null -> group(c.group)
            c.notGroup != null -> group(c.notGroup)?.not()
            else -> onQuestion(c, requireNotNull(pack.question(requireNotNull(c.question))))
        }

    private fun group(key: String): Boolean? = or(groups.getValue(key).any.map(::all))

    private fun onQuestion(
        c: AnswerCondition,
        q: ProfileQuestion,
    ): Boolean? {
        val asked = asked(q) ?: return null
        val choices = answers.choices[q.key]
        val date = answers.dates[q.key]
        return when {
            !asked -> c.none != null
            choices == null && date == null -> if (q.optional) c.none != null else null
            c.inYear -> date != null && date.year >= taxYear
            c.any != null -> choices.orEmpty().any { it in c.any }
            else -> choices.orEmpty().none { it in c.none.orEmpty() }
        }
    }

    private fun asked(q: ProfileQuestion): Boolean? = if (q.askWhen.isEmpty()) true else or(q.askWhen.map(::holds))

    /** The unanswered questions that keep [o] open, in the order they are asked. */
    private fun missingOf(o: PersonObligation): List<String> {
        val open = o.because.map { it.`when` }.filter { all(it) == null } + listOf(o.unless).filter { all(it) == null }
        val other =
            pack.obligations
                .firstOrNull { it.key == o.alongside }
                ?.let(::missingOf)
                .orEmpty()
        val keys = open.flatten().flatMap(::missing).toSet() + other
        return pack.questions.map { it.key }.filter { it in keys }
    }

    private fun missing(c: AnswerCondition): List<String> {
        if (holds(c) != null) return emptyList()
        val group = c.group ?: c.notGroup
        if (group != null) {
            return groups
                .getValue(group)
                .any
                .filter { all(it) == null }
                .flatten()
                .flatMap(::missing)
        }
        val question = requireNotNull(pack.question(requireNotNull(c.question)))
        return if (asked(question) == null) question.askWhen.flatMap(::missing) else listOf(question.key)
    }

    private fun and(values: List<Boolean?>): Boolean? =
        when {
            values.any { it == false } -> false
            values.any { it == null } -> null
            else -> true
        }

    private fun or(values: List<Boolean?>): Boolean? = and(values.map { it?.not() })?.not()
}
