package bg.taxfiller.filing.service

import bg.taxfiller.filing.mapper.ReturnSummaryMapper
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.FiledNoticeKeys
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ComputationRepository
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/** One `work.job.status_changed.v1` as [FiledNoticeService] reads it: ids and the new status only. */
data class JobStatusChange(
    val eventId: UUID,
    val firmId: UUID,
    val to: String,
    /** Absent until work-service sends it (AF60); such an event is ignored. */
    val caseId: UUID?,
)

/**
 * After the firm filed her return (AF60, flag `portal.return_summary`): a job of a firm's client's case moved to `filed`
 * asks notification-service to tell her (`notify.requested`, through the outbox in this transaction) with
 * `case.tax_to_pay` or `case.refund_due` from the sign of the latest stored result, nothing when nothing is due. The
 * command carries her account id, the case id and the key only, never an amount, declares the audience `account` (V28)
 * and names no firm, as notification-service refuses such a key from a firm. Its id is derived from the job event's id, so a redelivered event writes it once.
 */
@Service
class FiledNoticeService(
    private val cases: CaseRepository,
    private val computations: ComputationRepository,
    private val outbox: OutboxRepository,
    private val flags: FeatureFlags,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(FiledNoticeService::class.java)

    /** The key sent, or null when nothing was sent. */
    @Transactional
    fun onJobStatusChanged(change: JobStatusChange): String? {
        val caseId = change.caseId
        if (change.to != FILED || caseId == null) return null
        val case = cases.find(caseId) ?: return null
        if (case.firmId != change.firmId) {
            log.warn("filed job names a case of another firm caseId={}", caseId)
            return null
        }
        if (!flags.enabled(FeatureFlags.RETURN_SUMMARY, case.taxpayerId.toString())) return null
        val stored = computations.latest(case.id) ?: return null
        val key =
            when (ReturnSummaryMapper.resultOf(stored.result).kind) {
                ReturnSummaryMapper.TO_PAY -> FiledNoticeKeys.TAX_TO_PAY
                ReturnSummaryMapper.REFUND -> FiledNoticeKeys.REFUND_DUE
                else -> return null
            }
        val id = UUID.nameUUIDFromBytes("filing:filed-notice:${change.eventId}".toByteArray(Charsets.UTF_8))
        val command =
            NotifyRequested(
                eventId = id,
                occurredAt = clock.instant(),
                firmId = FiledNoticeKeys.NO_FIRM,
                actorId = null,
                eventKey = key,
                recipientIds = listOf(case.taxpayerId.toString()),
                refs = mapOf("caseId" to case.id.toString()),
                recipientAudience = FiledNoticeKeys.AUDIENCE_ACCOUNT,
            )
        outbox.addOnce(id, NotifyContract.REQUESTED, json.writeValueAsString(command), clock.instant())
        return key
    }

    private companion object {
        const val FILED = "filed"
    }
}
