package bg.taxfiller.work.service

import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.Transition
import bg.taxfiller.work.event.ClientRecordFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.ApprovalKind
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.NraLetterKind
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import com.fasterxml.jackson.databind.node.ObjectNode

/**
 * NRA letters: about a company of a client group the caller may write (`clientId` required: the service keeps no
 * entity list); client and company never change. `toapproval` makes the sender the owner of a letter without one, and
 * from approval on the owner does not change (400 `immutable`) until the letter is sent back. The partner's `approve`
 * stores who approved (`partnerApprovedBy`); a send-back keeps `input.comment` as the history note.
 */
class NraLetterRules(
    private val clients: ClientReferences,
) : RecordRules {
    override val type = NraLetterKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data
        val clientId = uuidIn(data, RecordRules.CLIENT_ID) ?: throw ValidationFailedException(RecordRules.CLIENT_ID, "required")
        clients.requireSameClient(draft.before, clientId)
        if (draft.before != null && data.path(ENTITY_ID) != draft.before.data.path(ENTITY_ID)) {
            throw ValidationFailedException(ENTITY_ID, "immutable")
        }
        clients.requireClient(draft.caller, clientId, WorkPermissions.JOB_WRITE)
        AuthorRules.requireSame(draft, NraLetterKind.OWNER_ID, setOf(NraLetterKind.RECEIVED, NraLetterKind.DRAFTING))
        return data
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        if (move.to == NraLetterKind.APPROVAL) AuthorRules.nameSender(context, data, NraLetterKind.OWNER_ID)
        if (move.to == NraLetterKind.FILED) data.put(NraLetterKind.PARTNER_APPROVED_BY, context.caller.sub)
        MoveInputs.text(context, NraLetterKind.COMMENT, MAX_COMMENT)
        return data
    }

    override fun moveNote(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): String? =
        AuthorRules.noSecondReviewer(context, move, NraLetterKind.OWNER_ID, setOf("approve"))
            ?: MoveInputs.text(context, NraLetterKind.COMMENT, MAX_COMMENT)

    private companion object {
        const val ENTITY_ID = "entityId"
        const val MAX_COMMENT = 500
    }
}

/**
 * Client approvals: of a job (`jobId`, which never changes) and its client group (another is `not_job_client`); the
 * company defaults to the job's. One made by hand needs its job in review or client_approval (`not_in_review`) and no
 * other approval waiting (409 `duplicate`); a job in review then moves to client_approval. Made or sent again:
 * `work.approval.requested.v1`. An answered approval keeps its documents (`immutable`) and is not deleted (`approved`).
 */
class ApprovalRules(
    private val clients: ClientReferences,
    private val store: RecordStore,
    private val events: WorkEventRecorder,
    private val links: ApprovalLinks,
) : RecordRules {
    override val type = ApprovalKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val before = draft.before
        val jobId = uuidIn(data, ApprovalKind.JOB_ID) ?: throw ValidationFailedException(ApprovalKind.JOB_ID, "required")
        if (before != null &&
            jobId != uuidIn(before.data, ApprovalKind.JOB_ID)
        ) {
            throw ValidationFailedException(ApprovalKind.JOB_ID, "immutable")
        }
        val job =
            store.reader.find(RecordTables.JOB, draft.caller.firmId, jobId)?.let(store.rows::toModel)
                ?: throw ValidationFailedException(ApprovalKind.JOB_ID, "not_found")
        val clientId = uuidIn(data, RecordRules.CLIENT_ID)
        if (clientId != job.clientId) throw ValidationFailedException(RecordRules.CLIENT_ID, "not_job_client")
        clients.requireSameClient(before, clientId)
        clients.requireClient(draft.caller, job.clientId!!, WorkPermissions.JOB_WRITE)
        if (!data.has(ENTITY_ID)) {
            job.data
                .path(ENTITY_ID)
                .takeIf { it.isTextual }
                ?.let { data.put(ENTITY_ID, it.asText()) }
        }
        if (before == null) requireAwaitingApproval(job)
        if (before != null && before.status != ApprovalKind.SENT && data.path(DOCUMENT_IDS) != before.data.path(DOCUMENT_IDS)) {
            throw ValidationFailedException(DOCUMENT_IDS, "immutable")
        }
        return data
    }

    override fun saved(change: RecordChange) {
        val before = change.before
        val after = change.after ?: return
        val requested = before == null || (before.status == ApprovalKind.QUERY && after.status == ApprovalKind.SENT)
        val jobId = uuidIn(after.data, ApprovalKind.JOB_ID)!!
        if (requested) {
            events.approvalRequested(
                change.caller.eventActorId,
                ClientRecordFacts(after.firmId, after.id, after.clientId!!, uuidIn(after.data, ApprovalKind.CASE_ID)),
                jobId,
            )
        }
        if (before == null && store.reader.find(RecordTables.JOB, after.firmId, jobId)?.status == JobKind.REVIEW) {
            links.requestApproval(change.caller, jobId)
        }
    }

    override fun deleteBlocker(record: StoredRecord): String? = if (record.status == ApprovalKind.APPROVED) "approved" else null

    /** A new approval is for a job in review or client approval with none waiting already. */
    private fun requireAwaitingApproval(job: StoredRecord) {
        if (job.status != JobKind.REVIEW && job.status != JobKind.CLIENT_APPROVAL) {
            throw ValidationFailedException(ApprovalKind.JOB_ID, "not_in_review")
        }
        if (links.waiting(job.firmId, job.id)) throw DuplicateRecordException()
    }

    private companion object {
        const val ENTITY_ID = "entityId"
        const val DOCUMENT_IDS = "documentIds"
    }
}
