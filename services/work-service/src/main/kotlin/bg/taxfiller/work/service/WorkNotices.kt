package bg.taxfiller.work.service

import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.WorkEventObserver
import bg.taxfiller.work.repository.PortalDirectory
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/** What the notices read and where they are written. */
data class WorkNoticePorts(
    val store: RecordStore,
    val portal: PortalDirectory,
    val responsible: ResponsibleMember,
    val outbox: OutboxWriter,
)

/** Every observer of the work events in turn, in the transaction of the change. */
class WorkEventObservers(
    private val observers: List<WorkEventObserver>,
) : WorkEventObserver {
    override fun observed(
        firmId: UUID,
        eventKey: String,
        facts: Map<String, String>,
    ) = observers.forEach { it.observed(firmId, eventKey, facts) }
}

/**
 * The notices that follow from a work event itself (AX11), as `notify.requested` with the catalogue key `work.<event>`:
 * a job to whoever was newly put on it, its new status, a document request and an approval to the client's contacts who
 * may answer it, their answer to the people of the job, an approved week to its member and a signed proposal to whoever
 * looks after the client. Whoever made the change is never told. Two events of a personal return stay silent, because
 * the person hears of them another way: the first request for documents (the journey shows it, `work.request.missing`
 * reminds) and the request to approve (filing's own notice to the account). notification-service decides the rest: the
 * flag `firm.notifications`, the channels and everybody's own settings. Ids only, never a title or a name.
 */
class WorkNotices(
    private val ports: WorkNoticePorts,
    private val json: ObjectMapper,
    private val clock: Clock,
) : WorkEventObserver {
    override fun observed(
        firmId: UUID,
        eventKey: String,
        facts: Map<String, String>,
    ) {
        when (eventKey) {
            REQUEST_SENT ->
                contacts(
                    firmId,
                    facts,
                    RecordTables.REQUEST,
                    UPLOAD,
                )?.let { send(firmId, eventKey, facts, it, RecipientAudience.CONTACT) }
            APPROVAL_REQUESTED ->
                contacts(firmId, facts, RecordTables.APPROVAL, APPROVE)?.let {
                    send(firmId, eventKey, facts, it, RecipientAudience.CONTACT)
                }
            else -> send(firmId, eventKey, facts, members(firmId, eventKey, facts), RecipientAudience.MEMBER)
        }
    }

    /** The contacts who may answer for the company it is about; null for a personal return's case. */
    private fun contacts(
        firmId: UUID,
        facts: Map<String, String>,
        table: String,
        right: String,
    ): List<String>? {
        if (CASE_ID in facts) return null
        val clientId = idOf(facts[CLIENT_ID]) ?: return null
        val id = facts[if (table == RecordTables.REQUEST) REQUEST_ID else APPROVAL_ID]
        val entityId =
            find(firmId, table, idOf(id))?.let { uuidIn(it.data, ENTITY_ID) }
                ?: jobOf(firmId, table, id)?.let { uuidIn(it.data, ENTITY_ID) }
        return ports.portal.contacts(firmId, clientId, right).filter { ports.portal.holds(firmId, it, clientId, right, entityId) }
    }

    private fun members(
        firmId: UUID,
        eventKey: String,
        facts: Map<String, String>,
    ): List<String> =
        when (eventKey) {
            JOB_ASSIGNED -> facts[NEW_MEMBERS].orEmpty().split(' ')
            JOB_STATUS -> if (answered(facts)) emptyList() else listOfNotNull(facts[JobKind.PREPARER_ID], facts[JobKind.REVIEWER_ID])
            APPROVAL_ANSWERED -> peopleOf(jobOf(firmId, RecordTables.APPROVAL, facts[APPROVAL_ID]))
            REQUEST_COMPLETED -> listOfNotNull(asker(firmId, facts))
            TIMESHEET_APPROVED -> listOfNotNull(facts[MEMBER_ID])
            PROPOSAL_SIGNED -> listOfNotNull(ports.responsible.of(firmId, null, idOf(facts[CLIENT_ID])))
            else -> emptyList()
        }

    /** The client's answer moved the job: `work.approval.answered` tells it already. */
    private fun answered(facts: Map<String, String>): Boolean = facts[FROM] == JobKind.CLIENT_APPROVAL && facts[TO] == JobKind.READY

    private fun asker(
        firmId: UUID,
        facts: Map<String, String>,
    ): String? {
        val preparer = jobOf(firmId, RecordTables.REQUEST, facts[REQUEST_ID])?.let { member(it, JobKind.PREPARER_ID) }
        return ports.responsible.of(firmId, preparer, idOf(facts[CLIENT_ID]))
    }

    private fun peopleOf(job: StoredRecord?): List<String> =
        job?.let { listOfNotNull(member(it, JobKind.PREPARER_ID), member(it, JobKind.REVIEWER_ID)) }.orEmpty()

    private fun member(
        job: StoredRecord,
        field: String,
    ): String? =
        job.data
            .path(field)
            .asText("")
            .ifBlank { null }

    /** The job the record [id] of [table] is about, or null. */
    private fun jobOf(
        firmId: UUID,
        table: String,
        id: String?,
    ): StoredRecord? = find(firmId, table, idOf(id))?.let { find(firmId, RecordTables.JOB, uuidIn(it.data, JOB_ID)) }

    private fun find(
        firmId: UUID,
        table: String,
        id: UUID?,
    ): StoredRecord? = id?.let { ports.store.reader.find(table, firmId, it) }?.let(ports.store.rows::toModel)

    private fun send(
        firmId: UUID,
        eventKey: String,
        facts: Map<String, String>,
        recipients: List<String>,
        audience: String,
    ) {
        val told = recipients.filter { it.isNotBlank() && it != facts[ACTOR_ID] }.distinct()
        if (told.isEmpty()) return
        val id = UUID.randomUUID()
        val now = clock.instant()
        val refs = facts.filterKeys { it in REFS }
        val command = NotifyRequested(id, now, firmId, null, KEY_PREFIX + eventKey, told, refs, audience)
        ports.outbox.add(id, NotifyContract.REQUESTED, json.writeValueAsString(command), now)
    }

    private fun idOf(text: String?): UUID? = text?.let { runCatching { UUID.fromString(it) }.getOrNull() }

    companion object {
        /** The members newly put on a job, separated by a space: a fact for observers, not a field of the event. */
        const val NEW_MEMBERS = "newMembers"
        private const val KEY_PREFIX = "work."
        private const val JOB_ASSIGNED = "job.assigned"
        private const val JOB_STATUS = "job.status_changed"
        private const val REQUEST_SENT = "request.sent"
        private const val REQUEST_COMPLETED = "request.completed"
        private const val APPROVAL_REQUESTED = "approval.requested"
        private const val APPROVAL_ANSWERED = "approval.answered"
        private const val TIMESHEET_APPROVED = "timesheet.approved"
        private const val PROPOSAL_SIGNED = "proposal.signed"
        private const val UPLOAD = "upload"
        private const val APPROVE = "approve"
        private const val ACTOR_ID = "actorId"
        private const val CASE_ID = "caseId"
        private const val CLIENT_ID = "clientId"
        private const val JOB_ID = "jobId"
        private const val ENTITY_ID = "entityId"
        private const val REQUEST_ID = "requestId"
        private const val APPROVAL_ID = "approvalId"
        private const val MEMBER_ID = "memberId"
        private const val FROM = "from"
        private const val TO = "to"
        private val REFS = setOf(CLIENT_ID, JOB_ID, REQUEST_ID, APPROVAL_ID, "proposalId")
    }
}
