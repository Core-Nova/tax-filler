package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EmailRequester
import bg.taxfiller.filing.config.ReminderProperties
import bg.taxfiller.filing.model.DeadlineSource
import bg.taxfiller.filing.model.DeadlineUnavailableException
import bg.taxfiller.filing.model.OpenCase
import bg.taxfiller.filing.repository.ReminderRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.messaging.EmailRecipient
import bg.taxfiller.messaging.EmailRequested
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID

/**
 * Deadline reminders (O07): an e-mail to the owner of an open return at each configured number of days before the filing
 * deadline (`deadlineOffsetsDays`, 30, 7 and 1 by default), once per case and offset. The deadline is read from tax-engine
 * (rule pack data, [DeadlineSource]); the offsets are configuration. A sweep sends only the nearest offset already reached,
 * so a service that was away does not send three mails at once, and nothing after the deadline.
 *
 * Safe on every replica: each case is claimed with one `insert ... on conflict` statement in `reminder_log` before the request
 * is made, so two replicas, a restart or a repeated sweep ask once; a request that fails releases its claim. The mail holds
 * a link and the deadline date, no tax data. Sent only between `deadlineWindowFromHour` and `deadlineWindowToHour` Sofia time.
 * Unsubscribing from the `reminders` category is applied by notification-service when the mail is sent.
 * Off unless `taxfiller.filing.reminders.deadline-enabled` (the flag `email.deadline_reminders`).
 */
@Service
class DeadlineReminderService(
    private val repository: ReminderRepository,
    private val details: TaxpayerDetailsRepository,
    private val requester: EmailRequester,
    private val deadlines: DeadlineSource,
    private val props: ReminderProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(DeadlineReminderService::class.java)

    /** One pass; returns how many reminders were requested. */
    fun sweepDeadlines(): Int {
        if (!props.enabled || !props.deadlineEnabled) return 0
        val zone = ZoneId.of(props.deadlineZone)
        val now = clock.instant().atZone(zone)
        if (now.hour < props.deadlineWindowFromHour || now.hour >= props.deadlineWindowToHour) return 0
        return repository.openTaxYears().sumOf { year -> sweepYear(year, now.toLocalDate()) }
    }

    private fun sweepYear(
        year: Int,
        today: LocalDate,
    ): Int {
        val due = deadlineOf(year) ?: return 0
        if (today.isAfter(due)) return 0
        val offset = props.deadlineOffsetsDays.sorted().firstOrNull { !today.isBefore(due.minusDays(it.toLong())) } ?: return 0
        val kind = "deadline_${offset}d"
        val marker = due.atStartOfDay().toInstant(ZoneOffset.UTC)
        return repository
            .openCasesUnclaimed(year, kind, marker, props.batchSize)
            .count { remind(it, kind, offset, due, marker) }
    }

    private fun deadlineOf(year: Int): LocalDate? =
        try {
            deadlines.filingDeadline(year)
        } catch (e: DeadlineUnavailableException) {
            log.warn("deadline not available year={} code={}", year, e.code)
            null
        }

    private fun remind(
        case: OpenCase,
        kind: String,
        offset: Int,
        due: LocalDate,
        marker: Instant,
    ): Boolean {
        val email = contactEmail(case.caseId) ?: return false
        if (!repository.claimForActivity(case.caseId, kind, marker)) return false
        val sent = requester.request(command(case.caseId, case.taxpayerId, email, offset, due))
        if (!sent) repository.release(case.caseId, kind)
        return sent
    }

    private fun command(
        caseId: UUID,
        taxpayerId: UUID,
        email: String,
        offset: Int,
        due: LocalDate,
    ) = EmailRequested(
        messageId = "deadline-${offset}d-$caseId-$due",
        template = "deadline_reminder",
        locale = props.locale,
        recipient = EmailRecipient(taxpayerId, email),
        params = mapOf("date" to due.toString(), "link" to "${props.publicBaseUrl}${props.returnPath}"),
        reason = "return.deadline_${offset}d",
    )

    private fun contactEmail(caseId: UUID): String? =
        details
            .find(caseId)
            ?.email
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
}
