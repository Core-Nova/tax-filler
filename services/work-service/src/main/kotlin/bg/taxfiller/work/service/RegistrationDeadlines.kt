package bg.taxfiller.work.service

import bg.taxfiller.records.IfMatch
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.DeadlineKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RegistrationKind
import bg.taxfiller.work.model.StoredRecord
import com.fasterxml.jackson.databind.node.JsonNodeFactory
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate

/** Keeps the firm's deadline register in step with a registration (TX14). */
interface RegistrationDeadlines {
    /** Called in the transaction of the change: [after] is null when the registration was deleted. */
    fun follow(
        caller: Caller,
        registration: StoredRecord,
        after: StoredRecord?,
    )
}

/** A day a registration must be ready by, and the rule it comes from. */
private data class DueDay(
    val rule: String,
    val due: LocalDate,
    val event: LocalDate,
)

/**
 * A registration's dates as deadline records (`registrationId`, set by the server): the term after the event until it is filed, and the
 * officer's date while instructions wait. A date reached by filing or answering becomes `met`; one that no longer counts
 * (withdrawn, refused, deleted, another event date) goes away. A deadline a member moved by hand is left alone. The
 * deadline register is by entity, so a company not founded yet has none: its date is on the registration.
 */
class RegistrationDeadlineSync(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val transitions: RecordTransitionService,
    private val rules: DeadlineRules,
    private val types: RegistrationTypes,
) : RegistrationDeadlines {
    private val store = core.store

    override fun follow(
        caller: Caller,
        registration: StoredRecord,
        after: StoredRecord?,
    ) {
        val system = Caller.systemFor(caller.firmId, caller.actorId)
        val wanted = after?.let(::dueDay)
        val open =
            store.reader
                .withField(RecordTables.DEADLINE, caller.firmId, DeadlineKind.REGISTRATION_ID, registration.id.toString())
                .map(store.rows::toModel)
                .filter { it.status == DeadlineKind.UPCOMING }
        val kept = open.filter { wanted != null && says(it, wanted) }
        val reached = after?.status == RegistrationKind.FILED || after?.status == RegistrationKind.ENTERED
        (open - kept.toSet()).forEach { if (reached) meet(system, it) else remove(system, it) }
        if (wanted != null && kept.isEmpty()) add(system, after, wanted)
    }

    private fun dueDay(registration: StoredRecord): DueDay? {
        val data = registration.data
        val event = dateIn(data, RegistrationKind.EVENT_DATE)
        val instructions = dateIn(data, RegistrationKind.INSTRUCTIONS_DUE)
        val due = dateIn(data, RegistrationKind.DUE)
        return when {
            uuidIn(data, RegistrationKind.ENTITY_ID) == null -> null
            registration.status == RegistrationKind.INSTRUCTIONS && instructions != null ->
                DueDay(LETTER_RULE, instructions, instructions)
            registration.status in RegistrationKind.BEFORE_FILING && due != null && event != null ->
                DueDay(types.of(data)?.term?.rule ?: LETTER_RULE, due, event)
            else -> null
        }
    }

    private fun says(
        deadline: StoredRecord,
        day: DueDay,
    ): Boolean = deadline.data.path(RULE_KEY).asText() == day.rule && dateIn(deadline.data, RegistrationKind.DUE) == day.due

    private fun meet(
        system: Caller,
        deadline: StoredRecord,
    ) {
        transitions.moveIn(DeadlineKind, system, deadline, MoveCommand(DeadlineKind.MET, emptyMap(), null))
    }

    private fun remove(
        system: Caller,
        deadline: StoredRecord,
    ) = commands.delete(DeadlineKind, system, deadline.id, IfMatch.etag(deadline.version))

    private fun add(
        system: Caller,
        registration: StoredRecord,
        day: DueDay,
    ) {
        val data = free(system, dataOf(registration, day), day.event)
        val server = JsonNodeFactory.instance.objectNode().put(DeadlineKind.REGISTRATION_ID, registration.id.toString())
        commands.createIn(DeadlineKind, system, data, server)
    }

    private fun dataOf(
        registration: StoredRecord,
        day: DueDay,
    ): ObjectNode {
        val data = JsonNodeFactory.instance.objectNode()
        data.put(RegistrationKind.ENTITY_ID, registration.data.path(RegistrationKind.ENTITY_ID).asText())
        data.put(RecordRules.CLIENT_ID, clientOf(registration).toString())
        data.put(RULE_KEY, day.rule).put("year", day.due.year).put(RegistrationKind.DUE, day.due.toString())
        return data.put(RegistrationKind.TITLE, registration.data.path(RegistrationKind.TITLE).asText())
    }

    /** The register holds one deadline per entity, rule and period: a second event of the day is `2027-03-10/2`. */
    private fun free(
        system: Caller,
        data: ObjectNode,
        event: LocalDate,
    ): ObjectNode =
        generateSequence(1) { it + 1 }
            .map { n -> data.deepCopy().put("period", if (n == 1) "$event" else "$event/$n") }
            .first { !rules.taken(system, null, it) }

    private companion object {
        const val RULE_KEY = "ruleKey"

        /** The rule of an authority's date in a letter (instructions of the registration officer). */
        const val LETTER_RULE = "letter_response"
    }
}
