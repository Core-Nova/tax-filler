package bg.taxfiller.work.service

import bg.taxfiller.messaging.CreateFromTemplate
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.work.entity.AutomationRunRow
import bg.taxfiller.work.entity.DueRun
import bg.taxfiller.work.model.AutomationKind
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.WorkEventObserver
import bg.taxfiller.work.repository.AutomationStore
import bg.taxfiller.work.repository.PortalDirectory
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** What the engine reads and writes besides its own store. */
data class AutomationPorts(
    val store: AutomationStore,
    val records: RecordStore,
    val portal: PortalDirectory,
    val outbox: OutboxWriter,
    val transactions: FirmTransactions,
)

/**
 * Runs automation rules ([AutomationRules] describes the language). Each work event recorded here (and a signed
 * proposal) is offered to the firm's rules that are on and wait for it, in the transaction of the change: a rule
 * without `afterDays` runs at once, one with it waits in `automation_run` until [sweep] finds it due. A run checks the
 * conditions against the event's facts (plus the current `jobStatus`, `entityId` and `clientId` of a job the event
 * names, and the current `deadlineStatus` and `entityId` of a deadline) and issues the rule's command through the
 * outbox (never a direct call), or is `skipped`. An issued run of a rule with `repeatEveryDays` waits again. Commands carry ids and codes only; the rule id is in their refs.
 */
class AutomationEngine(
    private val ports: AutomationPorts,
    private val json: ObjectMapper,
    private val clock: Clock,
) : WorkEventObserver {
    override fun observed(
        firmId: UUID,
        eventKey: String,
        facts: Map<String, String>,
    ) {
        val now = clock.instant()
        ports.store.enabledFor(firmId, eventKey).map(ports.records.rows::toModel).forEach { rule ->
            val afterDays =
                rule.data
                    .path(AutomationRules.TRIGGER)
                    .path(AutomationRules.AFTER_DAYS)
                    .asLong(0)
            val run = AutomationRunRow(UUID.randomUUID(), firmId, rule.id, eventKey, json.writeValueAsString(facts), now, null, null)
            if (afterDays > 0) {
                ports.store.addRun(run.copy(dueAt = now.plus(Duration.ofDays(afterDays))))
            } else {
                ports.store.addRun(run)
                fire(rule, run, now)
            }
        }
    }

    /** Fires up to [limit] waiting runs that are due, each in its firm's own transaction; returns how many it found. */
    fun sweep(limit: Int): Int {
        val due = ports.transactions.withoutFirm { ports.store.dueRuns(clock.instant(), limit) }
        due.forEach { ports.transactions.inFirm(it.firmId) { runDue(it) } }
        return due.size
    }

    private fun runDue(due: DueRun) {
        val run = ports.store.findRunForUpdate(due.firmId, due.runId) ?: return
        if (run.firedAt != null) return
        val now = clock.instant()
        val rule =
            ports.records.reader
                .find(RecordTables.AUTOMATION, due.firmId, run.automationId)
                ?.let(ports.records.rows::toModel)
        if (rule == null || rule.status != AutomationKind.ON) {
            ports.store.finish(due.firmId, run.id, now, CANCELLED)
            return
        }
        fire(rule, run, now)
    }

    /** Checks the conditions, issues the command or skips, records the outcome and, when issued, the repeat. */
    private fun fire(
        rule: StoredRecord,
        run: AutomationRunRow,
        now: Instant,
    ) {
        val facts = enriched(run.firmId, json.readValue(run.facts, FACTS))
        val action = rule.data.path(AutomationRules.ACTION)
        val issued = holds(rule.data.path(AutomationRules.CONDITIONS), facts) && issue(rule, action, facts, now)
        ports.store.finish(run.firmId, run.id, now, if (issued) ISSUED else SKIPPED)
        val repeat = rule.data.path(AutomationRules.REPEAT_EVERY_DAYS).asLong(0)
        if (issued && repeat > 0) {
            val next =
                AutomationRunRow(
                    UUID.randomUUID(),
                    run.firmId,
                    rule.id,
                    run.eventKey,
                    run.facts,
                    now.plus(Duration.ofDays(repeat)),
                    null,
                    null,
                )
            ports.store.addRun(next)
        }
    }

    /** The event's facts plus what a job or a deadline it names says now: a rule that waited sees what changed since. */
    private fun enriched(
        firmId: UUID,
        facts: Map<String, String>,
    ): Map<String, String> {
        val deadline = named(firmId, RecordTables.DEADLINE, facts[DEADLINE_ID])
        val job = named(firmId, RecordTables.JOB, facts[JOB_ID])
        val now =
            listOfNotNull(deadline?.let { DEADLINE_STATUS to it.status }, job?.let { JOB_STATUS to it.status }).toMap()
        return ofRecord(deadline) + ofRecord(job) + facts + now
    }

    private fun named(
        firmId: UUID,
        table: String,
        id: String?,
    ): StoredRecord? =
        id
            ?.let { runCatching { UUID.fromString(it) }.getOrNull() }
            ?.let { ports.records.reader.find(table, firmId, it) }
            ?.let(ports.records.rows::toModel)

    private fun ofRecord(record: StoredRecord?): Map<String, String> =
        listOfNotNull(
            record
                ?.data
                ?.path(ENTITY_ID)
                ?.asText(null)
                ?.let { ENTITY_ID to it },
            record?.clientId?.let { CLIENT_ID to it.toString() },
        ).toMap()

    private fun holds(
        conditions: JsonNode,
        facts: Map<String, String>,
    ): Boolean =
        conditions.all { condition ->
            val fact = facts[condition.path(AutomationRules.FIELD).asText()]
            fact != null && compare(fact, condition.path(AutomationRules.OP).asText(), condition.path(AutomationRules.VALUE))
        }

    private fun compare(
        fact: String,
        op: String,
        value: JsonNode,
    ): Boolean =
        when (op) {
            "eq" -> fact == value.asText()
            "ne" -> fact != value.asText()
            AutomationRules.IN -> value.any { it.asText() == fact }
            "gte" -> order(fact, value.asText()) >= 0
            "lte" -> order(fact, value.asText()) <= 0
            else -> false
        }

    /** Numbers as numbers, anything else (ISO dates, codes) as text. */
    private fun order(
        left: String,
        right: String,
    ): Int {
        val a = left.toBigDecimalOrNull()
        val b = right.toBigDecimalOrNull()
        return if (a != null && b != null) a.compareTo(b) else left.compareTo(right)
    }

    private fun issue(
        rule: StoredRecord,
        action: JsonNode,
        facts: Map<String, String>,
        now: Instant,
    ): Boolean {
        val params = action.path(AutomationRules.PARAMS)
        return when (action.path(AutomationRules.COMMAND).asText()) {
            NotifyContract.REQUESTED -> notify(rule, params, facts, now)
            WorkEvents.CREATE_FROM_TEMPLATE -> createFromTemplate(rule, params, facts, now)
            else -> false
        }
    }

    private fun notify(
        rule: StoredRecord,
        params: JsonNode,
        facts: Map<String, String>,
        now: Instant,
    ): Boolean {
        val recipients = recipientsOf(rule.firmId, params, facts)
        if (recipients.isEmpty()) return false
        val refs = facts.filterKeys { it.endsWith(ID_SUFFIX) && it != ACTOR_ID } + (AUTOMATION_ID to rule.id.toString())
        val id = UUID.randomUUID()
        val given = params.path(AutomationRules.EVENT_KEY).asText(null)
        val key = AutomationRules.noticeKey(given, params.path(AutomationRules.RECIPIENTS).asText())
        val command = NotifyRequested(id, now, rule.firmId, null, key, recipients, refs, audienceOf(params))
        ports.outbox.add(id, NotifyContract.REQUESTED, json.writeValueAsString(command), now)
        return true
    }

    /** V27: who the recipients are is the rule's own choice (`recipients`), so the audience is declared from it. */
    private fun audienceOf(params: JsonNode): String? =
        when (params.path(AutomationRules.RECIPIENTS).asText()) {
            AutomationRules.JOB_MEMBERS -> RecipientAudience.MEMBER
            AutomationRules.CLIENT_CONTACTS -> RecipientAudience.CONTACT
            else -> null
        }

    private fun recipientsOf(
        firmId: UUID,
        params: JsonNode,
        facts: Map<String, String>,
    ): List<String> =
        when (params.path(AutomationRules.RECIPIENTS).asText()) {
            AutomationRules.JOB_MEMBERS -> jobMembers(firmId, facts[JOB_ID])
            AutomationRules.CLIENT_CONTACTS -> {
                val clientId = facts[CLIENT_ID]?.let { runCatching { UUID.fromString(it) }.getOrNull() }
                clientId?.let { ports.portal.contacts(firmId, it, params.path(AutomationRules.RIGHT).asText()) }.orEmpty()
            }
            else -> emptyList()
        }

    private fun jobMembers(
        firmId: UUID,
        jobId: String?,
    ): List<String> {
        val id = jobId?.let { runCatching { UUID.fromString(it) }.getOrNull() } ?: return emptyList()
        val job =
            ports.records.reader
                .find(RecordTables.JOB, firmId, id)
                ?.let(ports.records.rows::toModel) ?: return emptyList()
        return listOf(JobKind.PREPARER_ID, JobKind.REVIEWER_ID).mapNotNull { job.data.path(it).asText(null) }.distinct().sorted()
    }

    private fun createFromTemplate(
        rule: StoredRecord,
        params: JsonNode,
        facts: Map<String, String>,
        now: Instant,
    ): Boolean {
        val clientId = facts[CLIENT_ID]?.let { runCatching { UUID.fromString(it) }.getOrNull() } ?: return false
        val templateId = params.path(AutomationRules.TEMPLATE_ID).asText(null)?.let(UUID::fromString) ?: rule.id
        val entityId = facts[ENTITY_ID]?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        val id = UUID.randomUUID()
        val command =
            CreateFromTemplate(
                id,
                now,
                rule.firmId,
                null,
                templateId,
                clientId,
                SOURCE,
                null,
                params.path(AutomationRules.PERIOD).asText(null),
                entityId,
                params.path(AutomationRules.SERVICE_KEY).asText(null),
            )
        ports.outbox.add(id, WorkEvents.CREATE_FROM_TEMPLATE, json.writeValueAsString(command), now)
        return true
    }

    private companion object {
        const val ISSUED = "issued"
        const val SKIPPED = "skipped"
        const val CANCELLED = "cancelled"
        const val SOURCE = "automation"
        const val JOB_ID = "jobId"
        const val DEADLINE_ID = "deadlineId"
        const val DEADLINE_STATUS = "deadlineStatus"
        const val JOB_STATUS = "jobStatus"
        const val ENTITY_ID = "entityId"
        const val CLIENT_ID = "clientId"
        const val ACTOR_ID = "actorId"
        const val AUTOMATION_ID = "automationId"
        const val ID_SUFFIX = "Id"
        val FACTS = object : TypeReference<Map<String, String>>() {}
    }
}
