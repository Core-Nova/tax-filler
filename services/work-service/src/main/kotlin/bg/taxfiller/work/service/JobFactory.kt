package bg.taxfiller.work.service

import bg.taxfiller.messaging.CreateFromTemplate
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.ProposalSigned
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.WorkEventObserver
import bg.taxfiller.work.repository.ConsumedEvents
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.UUID

/** What a job made by the system is for: client group, entity, service, period and the engagement it comes from. */
data class JobSeed(
    val clientId: UUID,
    val entityId: UUID,
    val serviceKey: String,
    val period: String?,
    val engagementId: UUID?,
)

/** The ports the factory uses besides the record commands: handled events, flags, JSON, automations, and who covers whom. */
data class JobFactoryPorts(
    val consumed: ConsumedEvents,
    val flags: FeatureFlags,
    val json: ObjectMapper,
    val observer: WorkEventObserver,
    val routing: AbsenceRouting,
    /** AF59: the due date, case and AML hold of a personal return job ([ReturnJobPlanner.NONE]: none). */
    val returns: ReturnJobPlanner = ReturnJobPlanner.NONE,
)

/**
 * Jobs the system makes: one per engagement of a signed proposal (`practice.proposal.signed.v1`) and one per
 * `work.create_from_template` command that names an entity and a service (automations issue it too; a template store is
 * a later item, so a command without them is ignored). Each event is handled once per firm (`consumed_event`), and an engagement and
 * period that already has a job gets no second one. Nothing is made for a firm with `firm.work` off. The job is
 * `waiting`, titled with the service key and period (never a name), and its history names `system`. A signed proposal
 * is also offered to the automations (`proposal.signed`, facts `clientId` and `proposalId`). No event names a preparer
 * today, so these jobs wait for a person to assign them; one that did would go to the cover like a task
 * ([AbsenceRouting]).
 */
class JobFactory(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val ports: JobFactoryPorts,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    /** One job per engagement, and the signature offered to automations (`proposal.signed`) the first time. */
    fun fromProposal(event: ProposalSigned) {
        val seeds = event.engagements.map { JobSeed(event.clientId, it.entityId, it.serviceKey, it.period, it.engagementId) }
        val facts = mapOf(RecordRules.CLIENT_ID to event.clientId.toString(), PROPOSAL_ID to event.proposalId.toString())
        make(event.firmId, event.eventId, PracticeEvents.PROPOSAL_SIGNED, seeds) {
            ports.observer.observed(event.firmId, PROPOSAL_SIGNED_KEY, facts)
        }
    }

    fun fromTemplate(command: CreateFromTemplate) {
        val entityId = command.entityId ?: return
        val serviceKey = command.serviceKey ?: return
        val seed = JobSeed(command.clientId, entityId, serviceKey, command.period, command.engagementId)
        make(command.firmId, command.eventId, WorkEvents.CREATE_FROM_TEMPLATE, listOf(seed))
    }

    private fun make(
        firmId: UUID,
        eventId: UUID,
        subject: String,
        seeds: List<JobSeed>,
        then: () -> Unit = {},
    ) {
        if (!ports.flags.enabled(FeatureFlags.WORK, firmId.toString(), emptySet())) return
        transactions.inFirm(firmId) {
            if (ports.consumed.firstTime(firmId, eventId, subject, clock.instant())) {
                seeds.filterNot { exists(firmId, it) }.forEach { makeOne(firmId, it) }
                then()
            }
        }
    }

    /** One job for [seed]; a personal return (AF59) gets its due date, its case and the AML hold from [JobFactoryPorts.returns]. */
    private fun makeOne(
        firmId: UUID,
        seed: JobSeed,
    ) {
        val data = dataOf(seed)
        val plan = ports.returns.plan(firmId, seed)
        plan?.due?.let { data.put(DUE, it.toString()) }
        val server = ports.routing.toCover(JobKind, firmId, data) ?: ports.json.createObjectNode()
        plan?.caseId?.let { server.put(JobKind.CASE_ID, it.toString()) }
        if (plan?.held == true) server.putArray(JobKind.HOLDS).add(JobKind.HOLD_AML)
        val job = commands.createIn(JobKind, Caller.system(firmId), data, server.takeIf { it.size() > 0 })
        if (plan != null) ports.returns.made(job)
    }

    private fun exists(
        firmId: UUID,
        seed: JobSeed,
    ): Boolean {
        val engagement = seed.engagementId ?: return false
        return store.reader
            .withField(RecordTables.JOB, firmId, ENGAGEMENT_ID, engagement.toString())
            .any {
                store.rows
                    .toModel(it)
                    .data
                    .path(PERIOD)
                    .asText("") == seed.period.orEmpty()
            }
    }

    private fun dataOf(seed: JobSeed) =
        ports.json.createObjectNode().apply {
            put(TITLE, listOfNotNull(seed.serviceKey, seed.period).joinToString(" "))
            put(RecordRules.CLIENT_ID, seed.clientId.toString())
            put(ENTITY_ID, seed.entityId.toString())
            put(SERVICE_KEY, seed.serviceKey)
            seed.period?.let { put(PERIOD, it) }
            seed.engagementId?.let { put(ENGAGEMENT_ID, it.toString()) }
        }

    private companion object {
        const val TITLE = "title"
        const val ENTITY_ID = "entityId"
        const val SERVICE_KEY = "serviceKey"
        const val PERIOD = "period"
        const val ENGAGEMENT_ID = "engagementId"
        const val PROPOSAL_ID = "proposalId"
        const val PROPOSAL_SIGNED_KEY = "proposal.signed"
        const val DUE = "due"
    }
}
