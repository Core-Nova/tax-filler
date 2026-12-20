package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.PurgeHold
import bg.taxfiller.identity.model.PurgeOutcome
import java.time.LocalDate
import java.util.UUID

/**
 * V17: warns one account by e-mail that it will be deleted from [deleteOn] unless the person signs in (template
 * `account_inactivity_warning`). Asked for inside the transaction that records the warning (identity outbox), so a
 * rolled-back claim mails nothing.
 */
fun interface InactivityNotifier {
    fun warn(
        userId: UUID,
        email: String,
        deleteOn: LocalDate,
    )
}

/** V17: counts of the inactivity purge (Micrometer in production, nothing in tests that do not look). */
interface InactivityMetrics {
    /** [count] accounts had [outcome] in one run. */
    fun counted(
        outcome: PurgeOutcome,
        count: Int,
    )

    /** How many accounts unused for the whole period are kept, per reason, as of the last run. */
    fun held(counts: Map<PurgeHold, Long>)

    companion object {
        val NONE: InactivityMetrics =
            object : InactivityMetrics {
                override fun counted(
                    outcome: PurgeOutcome,
                    count: Int,
                ) = Unit

                override fun held(counts: Map<PurgeHold, Long>) = Unit
            }
    }
}
