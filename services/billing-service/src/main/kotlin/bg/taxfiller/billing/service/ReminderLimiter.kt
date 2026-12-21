package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.ReminderPolicy
import bg.taxfiller.billing.model.ReminderRateLimitedException
import bg.taxfiller.billing.repository.ReminderStore
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Limits the payment reminders of one invoice ([ReminderPolicy]) and records each one that passes. Call it inside the
 * firm transaction that holds the invoice row's lock (`select ... for update`): the lock makes the check and the record
 * one step, so two reminders at once cannot both pass. Manual and automatic reminders share the same record.
 */
class ReminderLimiter(
    private val store: ReminderStore,
    private val policy: ReminderPolicy,
) {
    /** Records a reminder of [invoiceId] at [now] by [source], or refuses with 429 `reminder_rate_limited`. */
    fun admit(
        firmId: UUID,
        invoiceId: UUID,
        now: Instant,
        source: String,
    ) {
        val sent = store.sentSince(firmId, invoiceId, now.minus(policy.period))
        val wait = policy.wait(sent, now)
        if (wait != null) {
            val seconds = Duration.between(now, wait.allowedAt).seconds + 1
            throw ReminderRateLimitedException(wait, seconds)
        }
        store.add(firmId, invoiceId, now, source)
    }
}
