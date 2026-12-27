package bg.taxfiller.work.service

import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.entity.JobSubject
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.DeadlineKind
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.PenaltyRisk
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.RuleCondition
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.RulePenalty
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.DeadlineDecisionStore
import bg.taxfiller.work.repository.EntityRule
import bg.taxfiller.work.repository.PlanningReader
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate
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
    val decisions: DeadlineDecisionStore,
)

/** How many deadlines a generation made and found, and those it did not make because the pack asks what is not known here. */
data class Generated(
    val created: Int,
    val existing: Int,
    val conditional: List<PossibleDeadline> = emptyList(),
)

/** A deadline an entity may have (TX02): somebody decides on its open [conditions], or whether to use an [optional] one. */
data class PossibleDeadline(
    val entityId: UUID,
    val clientId: UUID,
    val ruleKey: String,
    val conditions: List<RuleCondition>,
    val optional: Boolean,
    val once: Boolean,
    val periods: List<PossiblePeriod>,
    /** Somebody of the firm said it does not apply this year (TX31). */
    val notApplicable: Boolean = false,
)

/** What a member decided about the open deadline [ruleKey] of [entityId] in [year] (TX31). */
data class DeadlineDecision(
    val entityId: UUID,
    val ruleKey: String,
    val year: Int,
    val notApplicable: Boolean,
)

/** One period of a [PossibleDeadline] with the rule pack's date. */
data class PossiblePeriod(
    val period: String?,
    val due: LocalDate,
)

/**
 * `/deadlines/generate?year=`: the deadlines of the tax-engine rule pack of [year] (its `deadlines` section, AX11),
 * one per company or person the firm has jobs for whose service the deadline names. Behind `firm.deadline_generation`
 * (off: 404) until that section exists; dates, periods and fines are the rule pack's (`[verify]` there), never made
 * here. Running it twice creates nothing twice. A deadline the pack ties to a fact this service does not have, an optional
 * one and one that comes once are not made but answered in `conditional` ([DeadlineApplicability]). The records are made by the system for the caller (their history
 * names the caller) and carry `generated: true`.
 */
class DeadlineGenerator(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val ports: DeadlineGeneratorPorts,
) {
    private val transactions = core.transactions
    private val clock = core.clock

    fun generate(
        caller: Caller,
        year: Int,
        bearerToken: String?,
    ): Generated {
        requireOpen(caller, year)
        val withPenalty = ports.flags.enabled(FeatureFlags.PENALTY_RISK, caller.firmId.toString(), rolesOf(caller))
        val deadlines = ports.source.deadlines(year, bearerToken)
        val system = Caller.systemFor(caller.firmId, caller.actorId)
        return transactions.inFirm(caller.firmId) {
            val applicability = DeadlineApplicability(deadlines)
            val subjects = ports.planning.jobSubjects(caller.firmId).map { GenerationSubject(it, system, year) }
            val made =
                subjects.map { makeFor(it, applicability, withPenalty) }.fold(Generated(0, 0)) { all, one ->
                    Generated(all.created + one.created, all.existing + one.existing, all.conditional + one.conditional)
                }
            val without = ports.decisions.notApplicable(caller.firmId, year)
            made.copy(conditional = made.conditional.map { it.copy(notApplicable = EntityRule(it.entityId, it.ruleKey) in without) })
        }
    }

    /**
     * Keeps that an open deadline does not apply to a company or person in a year, or takes that back (TX31). It changes no
     * deadline: only the next generation says so. An entity the firm has no job for is 404.
     */
    fun decide(
        caller: Caller,
        decision: DeadlineDecision,
    ) {
        requireOpen(caller, decision.year)
        val rule = EntityRule(decision.entityId, decision.ruleKey)
        transactions.inFirm(caller.firmId) {
            if (ports.planning.jobSubjects(caller.firmId).none { it.entityId == rule.entityId }) throw NotFoundException()
            if (decision.notApplicable) {
                ports.decisions.save(caller.firmId, decision.year, rule, caller.actorId, clock.instant())
            } else {
                ports.decisions.remove(caller.firmId, decision.year, rule)
            }
        }
    }

    private fun requireOpen(
        caller: Caller,
        year: Int,
    ) {
        if (year !in MIN_YEAR..MAX_YEAR) throw ValidationFailedException(YEAR, "out_of_range")
        if (!ports.flags.enabled(FeatureFlags.DEADLINE_GENERATION, caller.firmId.toString(), rolesOf(caller))) throw NotFoundException()
    }

    private fun rolesOf(caller: Caller) = caller.principal?.wsRoles.orEmpty()

    /** One company or person of a generation, with the system caller that makes its records. */
    private data class GenerationSubject(
        val subject: JobSubject,
        val system: Caller,
        val year: Int,
    )

    private fun makeFor(
        run: GenerationSubject,
        applicability: DeadlineApplicability,
        withPenalty: Boolean,
    ): Generated {
        val decided = applicability.of(run.subject.serviceKeys)
        val (existing, missing) = decided.applies.partition { ports.rules.taken(run.system, null, dataOf(run.subject, run.year, it)) }
        missing.forEach { commands.createIn(DeadlineKind, run.system, dataOf(run.subject, run.year, it), serverData(it, withPenalty)) }
        val open = decided.possible.filterNot { ports.rules.taken(run.system, null, dataOf(run.subject, run.year, it.deadline)) }
        return Generated(missing.size, existing.size, possibleOf(run.subject, open))
    }

    /** The open deadlines of [subject], one entry per rule with its periods. */
    private fun possibleOf(
        subject: JobSubject,
        open: List<OpenDeadline>,
    ): List<PossibleDeadline> =
        open.groupBy { it.deadline.ruleKey }.map { (ruleKey, rows) ->
            val first = rows.first()
            PossibleDeadline(
                entityId = subject.entityId,
                clientId = subject.clientId,
                ruleKey = ruleKey,
                conditions = first.conditions,
                optional = first.deadline.optional,
                once = first.deadline.once,
                periods = rows.map { PossiblePeriod(it.deadline.period, it.deadline.due) },
            )
        }

    private fun dataOf(
        subject: JobSubject,
        year: Int,
        deadline: RuleDeadline,
    ): ObjectNode =
        ports.json.createObjectNode().apply {
            put(ENTITY_ID, subject.entityId.toString())
            put(RecordRules.CLIENT_ID, subject.clientId.toString())
            put(RULE_KEY, deadline.ruleKey)
            put(YEAR, year)
            deadline.period?.let { put(PERIOD, it) }
            put(TITLE, titleOf(deadline))
            put(DUE, deadline.due.toString())
        }

    /** What a person reads in every list: the rule's name with its period; the key only when the pack names no rule. */
    private fun titleOf(deadline: RuleDeadline): String {
        val period = deadline.period?.let { " · $it" }.orEmpty()
        return (deadline.title ?: deadline.ruleKey).take(MAX_TITLE - period.length) + period
    }

    /** The read-only fields of a generated deadline: `generated`, the date of the act when a day off moved it, and the pack's fine when `firm.penalty_risk` is on. */
    private fun serverData(
        deadline: RuleDeadline,
        withPenalty: Boolean,
    ): ObjectNode =
        ports.json.createObjectNode().put(DeadlineKind.GENERATED, true).apply {
            if (deadline.statutoryDue != deadline.due) put(DeadlineKind.STATUTORY_DUE, deadline.statutoryDue.toString())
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
        const val MAX_TITLE = 200
        const val ENTITY_ID = "entityId"
        const val RULE_KEY = "ruleKey"
        const val YEAR = "year"
        const val PERIOD = "period"
        const val TITLE = "title"
        const val DUE = "due"
    }
}
