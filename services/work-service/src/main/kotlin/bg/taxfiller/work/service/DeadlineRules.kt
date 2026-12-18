package bg.taxfiller.work.service

import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.DeadlineKind
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.PenaltyRisk
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.RulePenalty
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.PlanningReader
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * Deadlines: of a company or person (`entityId`, never changes), optionally of a client group the caller may write
 * and of a job (the job's client group; another one is `not_job_client`). One per entity, rule, year and period (409
 * `duplicate`). The date is the rule pack's or the member's; it is never computed here.
 */
class DeadlineRules(
    private val clients: ClientReferences,
    private val store: RecordStore,
) : RecordRules {
    override val type = DeadlineKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        if (draft.before != null && data.path(ENTITY_ID) != draft.before.data.path(ENTITY_ID)) {
            throw ValidationFailedException(ENTITY_ID, "immutable")
        }
        val named = uuidIn(data, RecordRules.CLIENT_ID)
        val jobClient =
            uuidIn(data, JOB_ID)?.let {
                store.reader.find(RecordTables.JOB, draft.caller.firmId, it)?.clientId
                    ?: throw ValidationFailedException(JOB_ID, "not_found")
            }
        if (jobClient != null &&
            named != null &&
            jobClient != named
        ) {
            throw ValidationFailedException(RecordRules.CLIENT_ID, "not_job_client")
        }
        val clientId = jobClient ?: named
        clients.requireSameClient(draft.before, clientId)
        if (clientId != null) {
            clients.requireClient(draft.caller, clientId, WorkPermissions.JOB_WRITE)
            data.put(RecordRules.CLIENT_ID, clientId.toString())
        }
        if (taken(draft.caller, draft.id, data)) throw DuplicateRecordException()
        return data
    }

    /** Whether another deadline of the same entity has the same rule, year and period. */
    fun taken(
        caller: Caller,
        id: UUID?,
        data: JsonNode,
    ): Boolean =
        store.reader
            .withField(RecordTables.DEADLINE, caller.firmId, ENTITY_ID, data.path(ENTITY_ID).asText())
            .filter { it.id != id }
            .map { store.rows.toModel(it).data }
            .any { other -> NATURAL_KEY.all { other.path(it).asText("") == data.path(it).asText("") } }

    private companion object {
        const val ENTITY_ID = "entityId"
        const val JOB_ID = "jobId"
        val NATURAL_KEY = listOf("ruleKey", "year", "period")
    }
}

/** What deadline generation uses besides the record commands. */
data class DeadlineGeneratorPorts(
    val source: DeadlineSource,
    val planning: PlanningReader,
    val rules: DeadlineRules,
    val flags: FeatureFlags,
    val json: ObjectMapper,
)

/** How many deadlines a generation made and found. */
data class Generated(
    val created: Int,
    val existing: Int,
)

/**
 * `/deadlines/generate?year=`: the deadlines of the tax-engine rule pack of [year] (its `deadlines` section, AX11),
 * one per company or person the firm has jobs for whose service the deadline names. Behind `firm.deadline_generation`
 * (off: 404) until that section exists; dates, periods and fines are the rule pack's (`[verify]` there), never made
 * here. Running it twice creates nothing twice. The records are made by the system for the caller (their history
 * names the caller) and carry `generated: true`.
 */
class DeadlineGenerator(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val ports: DeadlineGeneratorPorts,
) {
    private val transactions = core.transactions

    fun generate(
        caller: Caller,
        year: Int,
        bearerToken: String?,
    ): Generated {
        if (year !in MIN_YEAR..MAX_YEAR) throw ValidationFailedException(YEAR, "out_of_range")
        val roles = caller.principal?.wsRoles.orEmpty()
        if (!ports.flags.enabled(FeatureFlags.DEADLINE_GENERATION, caller.firmId.toString(), roles)) throw NotFoundException()
        val withPenalty = ports.flags.enabled(FeatureFlags.PENALTY_RISK, caller.firmId.toString(), roles)
        val deadlines = ports.source.deadlines(year, bearerToken)
        val system = Caller.systemFor(caller.firmId, caller.actorId)
        return transactions.inFirm(caller.firmId) {
            var created = 0
            var existing = 0
            ports.planning.jobSubjects(caller.firmId).forEach { subject ->
                deadlines.filter { it.serviceKeys.any(subject.serviceKeys::contains) }.forEach { deadline ->
                    val data = dataOf(subject.entityId, subject.clientId, year, deadline)
                    if (ports.rules.taken(system, null, data)) {
                        existing++
                    } else {
                        commands.createIn(DeadlineKind, system, data, serverData(deadline, withPenalty))
                        created++
                    }
                }
            }
            Generated(created, existing)
        }
    }

    private fun dataOf(
        entityId: UUID,
        clientId: UUID,
        year: Int,
        deadline: RuleDeadline,
    ): ObjectNode =
        ports.json.createObjectNode().apply {
            put(ENTITY_ID, entityId.toString())
            put(RecordRules.CLIENT_ID, clientId.toString())
            put(RULE_KEY, deadline.ruleKey)
            put(YEAR, year)
            deadline.period?.let { put(PERIOD, it) }
            put(TITLE, listOfNotNull(deadline.ruleKey, deadline.period).joinToString(" "))
            put(DUE, deadline.due.toString())
        }

    /** The read-only fields of a generated deadline: `generated`, and the pack's fine when `firm.penalty_risk` is on. */
    private fun serverData(
        deadline: RuleDeadline,
        withPenalty: Boolean,
    ): ObjectNode =
        ports.json.createObjectNode().put(DeadlineKind.GENERATED, true).apply {
            if (withPenalty) deadline.penalty?.let { putPenalty(it) }
        }

    private fun ObjectNode.putPenalty(penalty: RulePenalty) {
        penalty.max?.let { put(PenaltyRisk.MAX, it.toPlainString()) }
        put(PenaltyRisk.CURRENCY, penalty.currency)
        put(PenaltyRisk.REF, penalty.legalRef)
        put(PenaltyRisk.VERIFY, penalty.verify)
    }

    private companion object {
        const val MIN_YEAR = 2020
        const val MAX_YEAR = 2100
        const val ENTITY_ID = "entityId"
        const val RULE_KEY = "ruleKey"
        const val YEAR = "year"
        const val PERIOD = "period"
        const val TITLE = "title"
        const val DUE = "due"
    }
}
