package bg.taxfiller.work.service

import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import bg.taxfiller.work.repository.RecordReader
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * Tasks: of the firm (no client: internal work), of a client group the caller may write, or of a job (the job's client
 * group, filled in by the server; another `clientId` is 400 `not_job_client`). An entity needs its client group. The
 * client group never changes.
 */
class TaskRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
) : RecordRules {
    override val type = TaskKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val jobClient = uuidIn(data, JOB_ID)?.let { jobClientOf(draft, it) }
        val named = uuidIn(data, RecordRules.CLIENT_ID)
        if (jobClient != null &&
            named != null &&
            named != jobClient
        ) {
            throw ValidationFailedException(RecordRules.CLIENT_ID, "not_job_client")
        }
        val clientId = jobClient ?: named
        if (clientId == null && data.has(ENTITY_ID)) throw ValidationFailedException(RecordRules.CLIENT_ID, "required")
        clients.requireSameClient(draft.before, clientId)
        if (clientId != null) {
            clients.requireClient(draft.caller, clientId, WorkPermissions.JOB_WRITE)
            data.put(RecordRules.CLIENT_ID, clientId.toString())
        }
        return data
    }

    private fun jobClientOf(
        draft: Draft,
        jobId: UUID,
    ): UUID = reader.find(RecordTables.JOB, draft.caller.firmId, jobId)?.clientId ?: throw ValidationFailedException(JOB_ID, "not_found")

    private companion object {
        const val JOB_ID = "jobId"
        const val ENTITY_ID = "entityId"
    }
}
