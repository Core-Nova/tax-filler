package bg.taxfiller.work.service

import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.work.event.NotifyCommand
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.AlertedDeadline
import bg.taxfiller.work.model.DeadlineSteps
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordTables
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.repository.BookingStore
import bg.taxfiller.work.repository.DeadlineAlertStore
import bg.taxfiller.work.repository.MemberCalendar
import java.time.LocalDate
import java.util.UUID

/** Who may be told about a deadline: the client's team, the firm's active members and who covers for whom today. */
data class DeadlinePeople(
    val teams: BookingStore,
    val members: MemberCalendar,
    val absences: AbsenceProjection,
)

/**
 * Tells a firm about its open deadlines (TX30, flag `firm.deadline_reminders`, read per firm). [sweep] publishes
 * `work.deadline.due_soon.v1` once at each step before the date and `work.deadline.missed.v1` once after it passed while the
 * record is still open; the record itself is not moved, because the firm may have filed and not noted it. Whoever does the
 * work gets one notice per pass however many deadlines it is about (`work.deadline.due_soon`, `work.deadline.overdue`): the
 * preparer of the deadline's job; without a job, or without a preparer, the client's lead, else the backup, else the only
 * member of a firm of one. A person away today is replaced by their cover. A deadline whose job is filed is left alone.
 * What was told is noted down, so a second pass or a second replica tells nothing twice. An alerted deadline that is met,
 * deleted or moved to another date is announced by `work.deadline.closed.v1`, so that readers stop counting it.
 */
class DeadlineReminders(
    core: RecordCore,
    private val alerts: DeadlineAlertStore,
    private val people: DeadlinePeople,
    private val events: WorkEventRecorder,
    private val flags: FeatureFlags,
    private val steps: DeadlineSteps,
) {
    private val transactions = core.transactions
    private val store = core.store
    private val clock = core.clock

    /** One pass over every firm with something to check; returns how many deadlines were told about. */
    fun sweep(): Int {
        val today = LocalDate.ofInstant(clock.instant(), AbsenceCover.FIRM_ZONE)
        return transactions
            .withoutFirm { alerts.firmsToCheck(steps.until(today)) }
            .filter { flags.enabled(FeatureFlags.DEADLINE_REMINDERS, it.toString(), emptySet()) }
            .sumOf { firm -> transactions.inFirm(firm) { check(firm, today) } }
    }

    private fun check(
        firmId: UUID,
        today: LocalDate,
    ): Int {
        alerts.takeOver(firmId).forEach { events.deadlineClosed(firmId, it) }
        val told =
            alerts
                .open(firmId, steps.from(today), steps.until(today))
                .map { Open(store.rows.toModel(it), firmId) }
                .filter { !it.jobDone && firstTime(firmId, it.deadline, today) }
        told.forEach { events.deadlineAlert(firmId, it.deadline, today) }
        val (overdue, soon) = told.partition { it.deadline.due < today }
        notify(firmId, OVERDUE, overdue)
        notify(firmId, DUE_SOON, soon)
        return told.size
    }

    /** Notes every step the deadline has reached; true when one of them is new. */
    private fun firstTime(
        firmId: UUID,
        deadline: AlertedDeadline,
        today: LocalDate,
    ): Boolean = steps.reached(deadline.due, today).count { alerts.markSent(firmId, deadline, it, clock.instant()) } > 0

    private fun notify(
        firmId: UUID,
        key: String,
        deadlines: List<Open>,
    ) {
        if (deadlines.isEmpty()) return
        val active = people.members.activeMembers(firmId).toSet()
        val recipients = deadlines.mapNotNull { responsible(firmId, it, active) }.distinct()
        if (recipients.isNotEmpty()) {
            events.notifyRequested(null, NotifyCommand(firmId, key, recipients, emptyMap(), RecipientAudience.MEMBER))
        }
    }

    private fun responsible(
        firmId: UUID,
        open: Open,
        active: Set<String>,
    ): String? {
        val team = open.deadline.clientId?.let { people.teams.team(firmId, it) }
        val person =
            listOfNotNull(open.preparer, team?.leadId, team?.backupId).firstOrNull { active.isEmpty() || it in active }
                ?: active.singleOrNull()
                ?: return null
        return people.absences.coverFor(firmId, person, open.deadline.clientId, clock.instant()) ?: person
    }

    /** An open deadline with what its job says: who prepares it, and whether the work is done already. */
    private inner class Open(
        record: StoredRecord,
        firmId: UUID,
    ) {
        private val job = uuidIn(record.data, JOB_ID)?.let { store.reader.find(RecordTables.JOB, firmId, it) }?.let(store.rows::toModel)

        val deadline =
            AlertedDeadline(record.id, LocalDate.parse(record.data.path(DUE).asText()), job?.id, record.clientId ?: job?.clientId)
        val jobDone = job != null && job.status in DONE
        val preparer: String? =
            job
                ?.data
                ?.path(JobKind.PREPARER_ID)
                ?.asText("")
                ?.ifBlank { null }
    }

    companion object {
        const val DUE_SOON = "work.deadline.due_soon"
        const val OVERDUE = "work.deadline.overdue"
        private const val JOB_ID = "jobId"
        private const val DUE = "due"
        private val DONE = setOf(JobKind.FILED, JobKind.INVOICED)
    }
}
