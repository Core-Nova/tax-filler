package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.entity.SweptFile
import bg.taxfiller.compliance.event.AmlFileFacts
import bg.taxfiller.compliance.event.ComplianceEventRecorder
import bg.taxfiller.compliance.event.NotifyCommand
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.ReviewPolicy
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.repository.HistoryEraser
import bg.taxfiller.compliance.repository.InactiveMembers
import bg.taxfiller.compliance.repository.ReminderStore
import bg.taxfiller.compliance.repository.SweepReader
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.RecipientAudience
import com.fasterxml.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID

/** What the sweeps read and keep besides the files: what is due, notices sent, inactive members, history lines, rounds, evidence. */
data class SweepPorts(
    val found: SweepReader,
    val reminders: ReminderStore,
    val inactive: InactiveMembers,
    val history: HistoryEraser,
    val rounds: AmlRounds,
    val evidence: EvidenceReleases,
)

/** The date of [field] of a file's `data`, or null when it has none. */
internal fun dateIn(
    record: StoredRecord,
    field: String,
): LocalDate? = dateOf(record.data, field)

/** The ISO date in [data]'s [field], or null when it has none. */
internal fun dateOf(
    data: JsonNode,
    field: String,
): LocalDate? =
    data
        .path(field)
        .takeIf { it.isTextual }
        ?.let { runCatching { LocalDate.parse(it.asText()) }.getOrNull() }

/**
 * Re-review reminders: an approved file whose review date is within the reminder lead gets one reminder per review
 * date, `compliance.aml.rereview_due.v1` and `notify.requested` (event key `compliance.aml.rereview_due`, ids only) to
 * its preparer and reviewer who are not deactivated; on the review date itself the system moves it to `rereview` (the
 * checks start again). The due files are found across firms through the sweep's read-only policy; each is then
 * changed in a transaction bound to its own firm.
 */
class ReviewReminderService(
    core: RecordCore,
    private val transitions: RecordTransitionService,
    private val ports: SweepPorts,
    private val events: ComplianceEventRecorder,
    private val policy: ReviewPolicy,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val clock = core.clock

    /** One pass over at most [limit] files; returns how many it reminded or moved. */
    fun runOnce(limit: Int): Int {
        val today = LocalDate.ofInstant(clock.instant(), AmlFileRules.ZONE)
        val due = transactions.withoutFirm { ports.found.dueForReview(today, today.plus(policy.reminderLead), limit) }
        return due.count { transactions.inFirm(it.firmId) { remind(it, today) } }
    }

    private fun remind(
        file: SweptFile,
        today: LocalDate,
    ): Boolean {
        val kind = AmlFileKind
        val current = store.reader.findForUpdate(kind.table, file.firmId, file.id)?.let(store.rows::toModel) ?: return false
        val next = dateIn(current, kind.NEXT_REVIEW)
        if (current.status != kind.APPROVED || next == null || next.isAfter(today.plus(policy.reminderLead))) return false
        if (!ports.reminders.sent(file.firmId, file.id, next)) {
            ports.reminders.add(file.firmId, file.id, next, clock.instant())
            val facts = AmlFileFacts(file.firmId, file.id, current.clientId!!, AmlFileKind.ratingOf(current))
            events.amlFile(ComplianceEvents.AML_REREVIEW_DUE, null, facts)
            notify(current)
        }
        if (!next.isAfter(today)) {
            transitions.moveIn(kind, Caller.system(file.firmId), current, MoveCommand(kind.REREVIEW, emptyMap(), null))
        }
        return true
    }

    /** `notify.requested` to the file's preparer and reviewer, those identity reported deactivated left out. */
    private fun notify(file: StoredRecord) {
        val people =
            listOf(AmlFileKind.PREPARED_BY, AmlFileKind.APPROVED_BY)
                .mapNotNull {
                    file.data
                        .path(it)
                        .takeIf { node -> node.isTextual }
                        ?.asText()
                }.filter { runCatching { UUID.fromString(it) }.isSuccess }
                .distinct()
        val recipients = people - ports.inactive.among(file.firmId, people)
        if (recipients.isEmpty()) return
        val refs = mapOf(AML_FILE_ID to file.id.toString(), CLIENT_ID to file.clientId.toString())
        events.notifyRequested(null, NotifyCommand(file.firmId, REREVIEW_EVENT, recipients, refs, RecipientAudience.MEMBER))
    }

    companion object {
        /** The notification key of a re-review reminder (notification-service's catalogue). */
        const val REREVIEW_EVENT = "compliance.aml.rereview_due"
        private const val AML_FILE_ID = "amlFileId"
        private const val CLIENT_ID = "clientId"
    }
}
