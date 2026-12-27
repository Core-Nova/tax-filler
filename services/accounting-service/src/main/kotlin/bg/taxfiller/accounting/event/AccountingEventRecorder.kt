package bg.taxfiller.accounting.event

import bg.taxfiller.messaging.AccountingEvents
import bg.taxfiller.messaging.AccountingProfileChanged
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.PayrollRunStatusChanged
import bg.taxfiller.messaging.VatPeriodStatusChanged
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.YearMonth
import java.util.UUID

/** What happened to a profile. [key] is the code on the bus. */
enum class ProfileChange(
    val key: String,
) {
    CREATED("created"),
    EDITED("edited"),
    ARCHIVED("archived"),
    RESTORED("restored"),
    ERASED("erased"),
}

/** What a profile event names: ids and the kind of change. */
data class ProfileFacts(
    val firmId: UUID,
    val profileId: UUID,
    val clientId: UUID,
    val entityId: UUID,
    val change: ProfileChange,
)

/** What the event of a VAT or payroll month names: ids, the month and its statuses. */
data class PeriodFacts(
    val firmId: UUID,
    val periodId: UUID,
    val clientId: UUID,
    val entityId: UUID,
    val month: YearMonth,
    val from: String,
    val to: String,
)

/**
 * Records accounting-service's events in the caller's transaction through its outbox. Ids and codes only: never an
 * amount, a VAT number, a partner, a person or a reason. [actorId][profileChanged] is the member who acted, or null for the system.
 */
interface AccountingEventRecorder {
    fun profileChanged(
        actorId: String?,
        profile: ProfileFacts,
    )

    fun periodMoved(
        actorId: String?,
        period: PeriodFacts,
    )

    fun payrollRunMoved(
        actorId: String?,
        run: PeriodFacts,
    )
}

class OutboxAccountingEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : AccountingEventRecorder {
    override fun profileChanged(
        actorId: String?,
        profile: ProfileFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            AccountingProfileChanged(
                id,
                clock.instant(),
                profile.firmId,
                actorId,
                profile.profileId,
                profile.clientId,
                profile.entityId,
                profile.change.key,
            )
        outbox.add(id, AccountingEvents.PROFILE_CHANGED, json.writeValueAsString(payload), clock.instant())
    }

    override fun periodMoved(
        actorId: String?,
        period: PeriodFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            VatPeriodStatusChanged(
                id,
                clock.instant(),
                period.firmId,
                actorId,
                period.periodId,
                period.clientId,
                period.entityId,
                period.month.toString(),
                period.from,
                period.to,
            )
        outbox.add(id, AccountingEvents.VAT_PERIOD_STATUS_CHANGED, json.writeValueAsString(payload), clock.instant())
    }

    override fun payrollRunMoved(
        actorId: String?,
        run: PeriodFacts,
    ) {
        val id = UUID.randomUUID()
        val month = run.month.toString()
        val payload =
            PayrollRunStatusChanged(
                id,
                clock.instant(),
                run.firmId,
                actorId,
                run.periodId,
                run.clientId,
                run.entityId,
                month,
                run.from,
                run.to,
            )
        outbox.add(id, AccountingEvents.PAYROLL_RUN_STATUS_CHANGED, json.writeValueAsString(payload), clock.instant())
    }
}
