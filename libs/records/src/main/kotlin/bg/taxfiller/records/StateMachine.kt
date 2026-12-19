package bg.taxfiller.records

import bg.taxfiller.web.ForbiddenException

/**
 * One move of a record's state machine: action [key] (`approve`) from any of [from] to [to], for a caller holding
 * [permission] (a catalogue key), asking for [input] fields. [guard] says why the move is refused for this record and
 * caller (a workflow deny reason such as `reviewer_must_differ`), or null when it may go ahead. [automatic] marks a move
 * only the system makes and names what makes it (an event such as `billing.firm_invoice.issued.v1`, or a sweep): a
 * member is never offered it and is refused with `permission_missing` (AF52 serves it as the kind's automation).
 */
data class Transition<C>(
    val key: String,
    val from: Set<String>,
    val to: String,
    val permission: String,
    val input: List<String> = emptyList(),
    val guard: (C) -> String? = { null },
    val automatic: String? = null,
)

/**
 * A record type's statuses and moves. [tones] names every status with its tone. The service still asks the permission
 * guard for [Transition.permission] (so the decision is recorded); this class finds the move, runs its guard and
 * lists the moves a caller may make now. [isSystem] says whether a context is the system's own (needed as soon as a
 * move is [Transition.automatic]).
 */
class StateMachine<C>(
    val type: String,
    private val tones: Map<String, Tone>,
    private val transitions: List<Transition<C>>,
    private val isSystem: ((C) -> Boolean)? = null,
) {
    init {
        val unknown = transitions.flatMap { it.from + it.to }.filterNot { it in tones }
        require(unknown.isEmpty()) { "$type: statuses without a tone: ${unknown.distinct()}" }
        val keys = transitions.map { it.key to it.from }
        require(keys.size == keys.toSet().size) { "$type: a transition key is defined twice for the same status" }
        require(isSystem != null || transitions.none { it.automatic != null }) { "$type: automatic moves need isSystem" }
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
            .filter { current in it.from && mover(it, context) == null && may(it.permission) && it.guard(context) == null }
            .map { RecordAction(it.key, ActionKind.TRANSITION, it.to, it.input) }

    /**
     * The move from [current] to [to]: 409 `transition_not_allowed` when there is none, 403 with the guard's code when
     * its guard refuses (or `permission_missing` when a member asks for an automatic move). The caller then checks
     * [Transition.permission] with the permission guard and saves.
     */
    fun move(
        current: String,
        to: String,
        context: C,
    ): Transition<C> {
        val transition = transitions.firstOrNull { current in it.from && it.to == to } ?: throw TransitionNotAllowedException(current, to)
        (mover(transition, context) ?: transition.guard(context))?.let { throw ForbiddenException(it) }
        return transition
    }

    /**
     * The lifecycle as `GET /v1/record-kinds` serves it (AF52): [initialStatus] first, then the other statuses in the
     * order of [tones]; the moves of this machine, then those of [more] (moves the service makes outside `/transitions`,
     * such as a client's answer, on any context type); a status no move leaves is terminal. The very lists [move] and
     * [actions] use, never a copy.
     */
    fun lifecycle(
        initialStatus: String,
        more: List<StateMachine<*>> = emptyList(),
    ): RecordLifecycle {
        require(initialStatus in tones) { "$type: unknown initial status '$initialStatus'" }
        val moves = transitions + more.flatMap { it.transitions }
        val order = listOf(initialStatus) + tones.keys.filter { it != initialStatus }
        val left = moves.flatMap { it.from }.toSet()
        return RecordLifecycle(
            type,
            initialStatus,
            order.map { LifecycleStatus(it, tones.getValue(it), it !in left) },
            moves.map { LifecycleTransition(it.key, it.from.toList(), it.to, it.permission, it.input, it.automatic) },
        )
    }

    private fun mover(
        transition: Transition<C>,
        context: C,
    ): String? = if (transition.automatic != null && isSystem?.invoke(context) != true) PERMISSION_MISSING else null

    private companion object {
        const val PERMISSION_MISSING = "permission_missing"
    }
}
