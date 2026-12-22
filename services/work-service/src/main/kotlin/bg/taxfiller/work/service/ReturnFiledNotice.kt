package bg.taxfiller.work.service

import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.work.event.NotifyCommand
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.ReturnNoticeKeys
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.repository.PortalDirectory

/** Tells the client that the firm filed her return (AF60); [NONE] tells nobody. */
fun interface ReturnFiledNotice {
    /** [job] moved to filed, in the caller's transaction. */
    fun filed(
        caller: Caller,
        job: StoredRecord,
    )

    companion object {
        val NONE = ReturnFiledNotice { _, _ -> }
    }
}

/**
 * [ReturnFiledNotice] over `notify.requested` (flag `portal.journey`, read per firm): a filed job with a return's case
 * (`caseId`) sends `work.return.filed` to the client group's portal contacts with the `approve` right, refs `jobId`,
 * `clientId` and `caseId` only (never the NRA number or an amount). A job without a case, or no such contact, sends
 * nothing.
 */
class PortalReturnFiledNotice(
    private val portal: PortalDirectory,
    private val events: WorkEventRecorder,
    private val flags: FeatureFlags,
) : ReturnFiledNotice {
    override fun filed(
        caller: Caller,
        job: StoredRecord,
    ) {
        val caseId = uuidIn(job.data, JobKind.CASE_ID) ?: return
        val clientId = job.clientId ?: return
        if (!flags.enabled(FeatureFlags.JOURNEY, job.firmId.toString(), emptySet())) return
        val recipients = portal.contacts(job.firmId, clientId, APPROVE)
        if (recipients.isEmpty()) return
        val refs = mapOf(JOB_ID to job.id.toString(), CLIENT_ID to clientId.toString(), CASE_ID to caseId.toString())
        events.notifyRequested(
            caller.eventActorId,
            NotifyCommand(job.firmId, ReturnNoticeKeys.RETURN_FILED, recipients, refs, RecipientAudience.CONTACT),
        )
    }

    private companion object {
        const val APPROVE = "approve"
        const val JOB_ID = "jobId"
        const val CLIENT_ID = "clientId"
        const val CASE_ID = "caseId"
    }
}
