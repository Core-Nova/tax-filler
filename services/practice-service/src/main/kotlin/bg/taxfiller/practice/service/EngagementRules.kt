package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.EngagementFacts
import bg.taxfiller.practice.event.EngagementScope
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.ConsumerHolds
import bg.taxfiller.practice.model.EngagementKind
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.util.UUID

/**
 * The period codes of the engagement events, after the service's recurrence: `2026-03` (monthly), `2026-Q1`
 * (quarterly), `2026` (yearly, one-off or unknown). An engagement that names its `period` (AF59: the tax year of a
 * personal return, which is worked on the year after) is for that period instead.
 */
class EngagementPeriods(
    private val catalogue: ServiceCatalogue,
) {
    /** What an event names about [engagement], in the period of [date]. */
    fun facts(
        engagement: StoredRecord,
        date: LocalDate,
        endsOn: LocalDate? = null,
    ): EngagementFacts {
        val serviceKey = engagement.data.path(SERVICE_KEY).asText()
        val recurrence =
            catalogue
                .find(engagement.firmId, serviceKey)
                ?.data
                ?.path(ServiceCatalogue.RECURRENCE)
                ?.asText()
        val entityId = UUID.fromString(engagement.data.path(ENTITY_ID).asText())
        val named =
            engagement.data
                .path(PERIOD)
                .takeIf { it.isTextual }
                ?.asText()
        val scope = EngagementScope(engagement.clientId, dateIn(engagement.data, FROM), endsOn, named != null)
        return EngagementFacts(engagement.id, entityId, serviceKey, named ?: period(date, recurrence), scope)
    }

    private fun period(
        date: LocalDate,
        recurrence: String?,
    ): String =
        when (recurrence) {
            "monthly" -> "%d-%02d".format(date.year, date.monthValue)
            "quarterly" -> "${date.year}-Q${(date.monthValue - 1) / MONTHS_PER_QUARTER + 1}"
            else -> date.year.toString()
        }

    companion object {
        const val SERVICE_KEY = "serviceKey"
        const val ENTITY_ID = "entityId"
        const val PERIOD = "period"
        private const val MONTHS_PER_QUARTER = 3
    }
}

/** Announces engagements starting and ending, each with the period code of its date. */
class EngagementEvents(
    private val periods: EngagementPeriods,
    private val events: PracticeEventRecorder,
) {
    /** Announces [engagement] and returns what the event named (a signed proposal passes it on to work-service). */
    fun created(
        actorId: String?,
        engagement: StoredRecord,
        date: LocalDate,
    ): EngagementFacts {
        val facts = periods.facts(engagement, date)
        events.engagementCreated(engagement.firmId, actorId, facts)
        return facts
    }

    fun ended(
        actorId: String?,
        engagement: StoredRecord,
        date: LocalDate,
    ) = events.engagementEnded(engagement.firmId, actorId, periods.facts(engagement, date, date))
}

/** What starting and ending an engagement sets off (its events and, for a prospect, becoming a client), and what holds one back (V44). */
data class EngagementEffects(
    val events: EngagementEvents,
    val activation: ClientActivation,
    val holds: ConsumerHolds = ConsumerHolds.NONE,
    val gate: AmlGate = AmlGate.NONE,
)

/** The engagement's own dates, checked together. */
private fun requireOrderedDates(data: ObjectNode) {
    val from = dateIn(data, FROM) ?: return
    val to = dateIn(data, TO) ?: return
    if (to.isBefore(from)) throw ValidationFailedException(TO, "before_from")
}

private const val FROM = "from"
private const val TO = "to"

/**
 * Engagements: of an entity of a client group the caller may write, for a service the catalogue offers, at a fee in
 * the currency of the year it starts. Entity and service never change. Starting one makes a prospect a client and
 * announces `practice.engagement.created.v1`; ending or deleting an active one announces `.ended.v1`. One made by a
 * signed proposal is not deleted (end it instead).
 */
class EngagementRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
    private val catalogue: ServiceCatalogue,
    effects: EngagementEffects,
    private val clock: Clock,
    private val terms: FeeTermsRules,
) : RecordRules {
    override val type = EngagementKind.type

    private val events = effects.events
    private val activation = effects.activation
    private val holds = effects.holds
    private val gate = effects.gate

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data
        val entityId = uuidIn(data, EngagementPeriods.ENTITY_ID)
        val serviceKey = data.path(EngagementPeriods.SERVICE_KEY).asText()
        val before = draft.before
        if (before != null) {
            if (uuidIn(before.data, EngagementPeriods.ENTITY_ID) !=
                entityId
            ) {
                throw ValidationFailedException(EngagementPeriods.ENTITY_ID, "immutable")
            }
            if (before.data.path(EngagementPeriods.SERVICE_KEY).asText() != serviceKey) {
                throw ValidationFailedException(EngagementPeriods.SERVICE_KEY, "immutable")
            }
        }
        val entity = entityId?.let { reader.find(RecordTables.ENTITY, draft.caller.firmId, it) }
        clients.requireClient(draft.caller, entity?.clientId, PracticePermissions.CLIENT_WRITE, EngagementPeriods.ENTITY_ID)
        if (before == null) catalogue.requireLive(draft.caller.firmId, serviceKey, EngagementPeriods.SERVICE_KEY)
        // V47: no work before the firm's own checks of the client are done (flag firm.aml_required)
        if (before == null) gate.requireCleared(draft.caller.firmId, entity!!.clientId)
        // V44: what a private person ordered online does not start by hand either before the withdrawal period has ended
        if (before == null && holds.held(draft.caller.firmId, entityId!!, serviceKey)) {
            throw ValidationFailedException(FROM, "within_withdrawal_period")
        }
        requireOrderedDates(data)
        terms.check(draft.caller, data, before?.data, dateIn(data, FROM))
        return data
    }

    /** The client group of the engagement's entity (checked by [prepare]). */
    override fun clientIdOf(draft: Draft): UUID {
        val entityId = uuidIn(draft.data, EngagementPeriods.ENTITY_ID)!!
        return reader.find(RecordTables.ENTITY, draft.caller.firmId, entityId)!!.clientId
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        val end = endDate(context) ?: dateIn(data, TO) ?: AbsenceCover.dayOf(clock.instant())
        val from = dateIn(data, FROM)
        if (from != null && end.isBefore(from)) throw ValidationFailedException(EngagementKind.END_DATE, "before_from")
        data.put(TO, end.toString())
        return data
    }

    override fun saved(change: RecordChange) {
        val before = change.before
        val after = change.after
        val actorId = change.caller.actorId
        when {
            before == null && after != null -> {
                events.created(actorId, after, dateIn(after.data, FROM) ?: AbsenceCover.dayOf(clock.instant()))
                activation.activate(after.firmId, after.clientId, change.caller.actor)
            }
            before?.status == EngagementKind.ACTIVE && after?.status != EngagementKind.ACTIVE -> {
                val ended = after ?: before
                events.ended(actorId, ended, dateIn(ended.data, TO) ?: AbsenceCover.dayOf(clock.instant()))
            }
        }
    }

    override fun deleteBlocker(record: StoredRecord): String? = if (record.data.path(PROPOSAL_ID).isTextual) "from_proposal" else null

    private fun endDate(context: TransitionContext): LocalDate? {
        val value = context.input[EngagementKind.END_DATE] ?: return null
        return try {
            LocalDate.parse(value as? String ?: throw ValidationFailedException(EngagementKind.END_DATE, "invalid"))
        } catch (_: DateTimeParseException) {
            throw ValidationFailedException(EngagementKind.END_DATE, "invalid")
        }
    }

    private companion object {
        const val PROPOSAL_ID = "proposalId"
    }
}
