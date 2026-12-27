package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Events of accounting-service (TX09, contracts/asyncapi/events.yaml): an entity's accounting profile changed, a VAT
 * month or a payroll month (TX12) moved. Stream `ACCOUNTING`, subjects `accounting.>`, kept 30 days like the other firm
 * events. Ids, codes and the month only, never an amount, a VAT number, a partner, an employee or a reason.
 */
object AccountingEvents {
    const val STREAM = "ACCOUNTING"
    const val PROFILE_CHANGED = "accounting.profile.changed.v1"
    const val VAT_PERIOD_STATUS_CHANGED = "accounting.vat_period.status_changed.v1"
    const val PAYROLL_RUN_STATUS_CHANGED = "accounting.payroll_run.status_changed.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("accounting.>"), RETENTION)
}

/**
 * Payload of `accounting.profile.changed.v1`. [change] is `created`, `edited`, `archived`, `restored` or `erased`;
 * [actorId] is the member who acted, or null for the system.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class AccountingProfileChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val profileId: UUID,
    val clientId: UUID,
    val entityId: UUID,
    val change: String,
)

/**
 * Payload of `accounting.vat_period.status_changed.v1`: the month [period] (`YYYY-MM`) of an entity went [from] one
 * status [to] another (`open`, `checked`, `approved`, `closed`, `filed`).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class VatPeriodStatusChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val vatPeriodId: UUID,
    val clientId: UUID,
    val entityId: UUID,
    val period: String,
    val from: String,
    val to: String,
)

/**
 * Payload of `accounting.payroll_run.status_changed.v1` (TX12): the payroll month [period] (`YYYY-MM`) of an employer went
 * [from] one status [to] another (the statuses of a VAT month). Never a person, how many there are, or an amount.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class PayrollRunStatusChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val payrollRunId: UUID,
    val clientId: UUID,
    val entityId: UUID,
    val period: String,
    val from: String,
    val to: String,
)
