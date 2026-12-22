package bg.taxfiller.work.service

import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.model.ApprovalKind
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredRecord
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.UUID

/**
 * What a job and its client approvals ask of each other: `request-approval` opens an approval, an approval made by hand
 * moves its job in review to client_approval. Both rules sit in the rules registry the record services are built on,
 * so this is wired lazily in config (an interface, never the services themselves).
 */
interface ApprovalLinks {
    /** Whether [jobId] has an approval waiting for the client (`sent`). */
    fun waiting(
        firmId: UUID,
        jobId: UUID,
    ): Boolean

    /** Opens a client approval for [job] (now in client_approval), in the caller's transaction. */
    fun openFor(
        caller: Caller,
        job: StoredRecord,
    )

    /** Moves [jobId] from review to client_approval (`request-approval`), as [caller], in their transaction. */
    fun requestApproval(
        caller: Caller,
        jobId: UUID,
    )
}

/** [ApprovalLinks] over the record commands and moves. */
class ApprovalLinkService(
    private val commands: RecordCommandService,
    private val transitions: RecordTransitionService,
    private val store: RecordStore,
    private val json: ObjectMapper,
) : ApprovalLinks {
    override fun waiting(
        firmId: UUID,
        jobId: UUID,
    ): Boolean =
        store.reader
            .withField(RecordTables.APPROVAL, firmId, ApprovalKind.JOB_ID, jobId.toString())
            .any { it.status == ApprovalKind.SENT }

    override fun openFor(
        caller: Caller,
        job: StoredRecord,
    ) {
        val data =
            json.createObjectNode().apply {
                put(ApprovalKind.JOB_ID, job.id.toString())
                put(RecordRules.CLIENT_ID, job.clientId.toString())
                job.data
                    .path(ENTITY_ID)
                    .takeIf { it.isTextual }
                    ?.let { put(ENTITY_ID, it.asText()) }
                job.data
                    .path(TITLE)
                    .takeIf { it.isTextual }
                    ?.let { put(TITLE, it.asText()) }
            }
        val server =
            job.data
                .path(JobKind.CASE_ID)
                .takeIf { it.isTextual }
                ?.let { json.createObjectNode().put(ApprovalKind.CASE_ID, it.asText()) }
        commands.createIn(ApprovalKind, caller, data, server)
    }

    override fun requestApproval(
        caller: Caller,
        jobId: UUID,
    ) {
        val job = store.reader.findForUpdate(JobKind.table, caller.firmId, jobId)?.let(store.rows::toModel) ?: throw NotFoundException()
        transitions.moveIn(JobKind, caller, job, MoveCommand(JobKind.CLIENT_APPROVAL, emptyMap(), null))
    }

    private companion object {
        const val ENTITY_ID = "entityId"
        const val TITLE = "title"
    }
}
