package bg.taxfiller.work.service

import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.dto.PortalReturn
import bg.taxfiller.work.dto.PortalReturnList
import bg.taxfiller.work.model.ApprovalKind
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.PortalReturnStatus
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.repository.ClientCaseStore
import bg.taxfiller.work.repository.PortalDirectory
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * `GET /v1/portal/returns?client=` (AF59, AF60, flag `portal.journey`, read per firm: off, 404): the client group's
 * personal returns as its portal contact sees them: one per job that carries a return's case (`caseId`), newest year
 * first, with the client-visible status ([PortalReturnStatus]), due date, NRA receipt number and time, the approval
 * waiting for her and the holds. Any portal access to the client group may read it (`portal.read`); another client's
 * contact, or a member, gets 404.
 */
class PortalReturnService(
    core: RecordCore,
    private val directory: PortalDirectory,
    private val cases: ClientCaseStore,
    private val flags: FeatureFlags,
) {
    private val transactions = core.transactions
    private val store = core.store

    fun list(
        caller: Caller,
        clientId: UUID,
    ): PortalReturnList {
        if (!flags.enabled(FeatureFlags.JOURNEY, caller.firmId.toString(), emptySet())) throw NotFoundException()
        return transactions.inFirm(caller.firmId) {
            if (!directory.hasAccess(caller.firmId, caller.sub, clientId)) throw NotFoundException()
            val years = cases.ofClient(caller.firmId, clientId).associate { it.caseId to it.taxYear }
            val jobs =
                store.reader
                    .withField(RecordTables.JOB, caller.firmId, CLIENT_ID, clientId.toString())
                    .map(store.rows::toModel)
                    .filter { it.clientId == clientId && it.data.hasNonNull(JobKind.CASE_ID) }
            PortalReturnList(jobs.map { view(caller.firmId, it, years) }.sortedByDescending { it.year ?: 0 })
        }
    }

    private fun view(
        firmId: UUID,
        job: StoredRecord,
        years: Map<UUID, Int>,
    ): PortalReturn {
        val caseId = uuidIn(job.data, JobKind.CASE_ID)
        val data = job.data
        return PortalReturn(
            jobId = job.id,
            caseId = caseId,
            year =
                caseId?.let(years::get) ?: data
                    .path(PERIOD)
                    .asText("")
                    .take(YEAR_LENGTH)
                    .toIntOrNull(),
            status = PortalReturnStatus.of(job.status),
            due = data.path(DUE).asText(null)?.let(LocalDate::parse),
            nraNumber = data.path(JobKind.NRA_NUMBER).asText(null),
            filedAt = data.path(JobKind.FILED_AT).asText(null)?.let(Instant::parse),
            approvalId = waitingApproval(firmId, job.id),
            holds = data.path(JobKind.HOLDS).map { it.asText() },
        )
    }

    private fun waitingApproval(
        firmId: UUID,
        jobId: UUID,
    ): UUID? =
        store.reader
            .withField(RecordTables.APPROVAL, firmId, ApprovalKind.JOB_ID, jobId.toString())
            .firstOrNull { it.status == ApprovalKind.SENT }
            ?.id

    private companion object {
        const val CLIENT_ID = "clientId"
        const val PERIOD = "period"
        const val DUE = "due"
        const val YEAR_LENGTH = 4
    }
}
