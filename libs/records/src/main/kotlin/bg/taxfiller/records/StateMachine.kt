package bg.taxfiller.records

import bg.taxfiller.web.ForbiddenException

/**
 * One move of a record's state machine: action [key] (`approve`) from any of [from] to [to], for a caller holding
 * [permission] (a catalogue key), asking for [input] fields. [guard] says why the move is refused for this record and
 * caller (a workflow deny reason such as `reviewer_must_differ`), or null when it may go ahead.
 */
data class Transition<C>(
    val key: String,
    val from: Set<String>,
    val to: String,
    val permission: String,
    val input: List<String> = emptyList(),
    val guard: (C) -> String? = { null },
)

/**
 * A record type's statuses and moves. [tones] names every status with its tone. The service still asks the permission
 * guard for [Transition.permission] (so the decision is recorded); this class finds the move, runs its guard and
 * lists the moves a caller may make now.
 */
class StateMachine<C>(
    val type: String,
    private val tones: Map<String, Tone>,
    private val transitions: List<Transition<C>>,
) {
    init {
        val unknown = transitions.flatMap { it.from + it.to }.filterNot { it in tones }
        require(unknown.isEmpty()) { "$type: statuses without a tone: ${unknown.distinct()}" }
        val keys = transitions.map { it.key to it.from }
        require(keys.size == keys.toSet().size) { "$type: a transition key is defined twice for the same status" }
    }

    val statuses: Set<String> get() = tones.keys

    /** The target of action [key] from [current], or null when there is no such move (bulk actions name moves by key). */
    fun targetOf(
        current: String,
        key: String,
    ): String? = transitions.firstOrNull { it.key == key && current in it.from }?.to

    fun status(key: String): RecordStatus = RecordStatus(key, tones[key] ?: error("$type: unknown status '$key'"))

    /** The moves from [current] this caller may make now: [may] says whether they hold a permission. */
    fun actions(
        current: String,
        context: C,
        may: (String) -> Boolean,
    ): List<RecordAction> =
        transitions
            .filter { current in it.from && may(it.permission) && it.guard(context) == null }
            .map { RecordAction(it.key, ActionKind.TRANSITION, it.to, it.input) }

    /**
     * The move from [current] to [to]: 409 `transition_not_allowed` when there is none, 403 with the guard's code when
     * its guard refuses. The caller then checks [Transition.permission] with the permission guard and saves.
     */
    fun move(
        current: String,
        to: String,
        context: C,
    ): Transition<C> {
        val transition = transitions.firstOrNull { current in it.from && it.to == to } ?: throw TransitionNotAllowedException(current, to)
        transition.guard(context)?.let { throw ForbiddenException(it) }
        return transition
    }
}
