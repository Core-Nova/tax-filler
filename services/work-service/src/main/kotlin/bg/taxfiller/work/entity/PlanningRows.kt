package bg.taxfiller.work.entity

import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * A row of `automation_run`: one firing of a rule for one event, due at [dueAt]; [facts] is the JSON text of the
 * event's ids and codes. [firedAt] and [outcome] (`issued`, `skipped`, `cancelled`) are set when it ran.
 */
data class AutomationRunRow(
    val id: UUID,
    val firmId: UUID,
    val automationId: UUID,
    val eventKey: String,
    val facts: String,
    val dueAt: Instant,
    val firedAt: Instant?,
    val outcome: String?,
)

/** A run the sweep found due: its firm and id only. */
data class DueRun(
    val firmId: UUID,
    val runId: UUID,
)

/** A row of `member_absence` (identity's `identity.member.absence_set.v1`): membership ids and dates only. */
data class MemberAbsenceRow(
    val firmId: UUID,
    val absenceId: UUID,
    val membershipId: UUID,
    val fromDate: LocalDate,
    val toDate: LocalDate,
    val coverMembershipId: UUID?,
)

/** A company or person the firm has jobs for: its client group and the service keys of those jobs. */
data class JobSubject(
    val entityId: UUID,
    val clientId: UUID,
    val serviceKeys: Set<String>,
)
