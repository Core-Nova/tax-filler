package bg.taxfiller.identity.event

import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.LoginFailed
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.UserDeleted
import bg.taxfiller.messaging.UserEvent
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * Records the account events that must not be lost. Writes an outbox row in the caller's transaction; the
 * relay publishes it, so a rolled-back change announces nothing and a committed one is announced at least once.
 * Payloads hold ids, a reason code and timestamps, never an address or a password.
 */
interface UserEventRecorder {
    fun userDeleted(
        userId: UUID,
        at: Instant,
    )

    /** [method] is how the account was made: `password` or `google` (GS12). */
    fun userRegistered(
        userId: UUID,
        method: String = PASSWORD,
    )

    /** [method]: `password` (the e-mail link) or `google` (the address Google verified). */
    fun userVerified(
        userId: UUID,
        method: String = PASSWORD,
    )

    /**
     * A failed sign-in; [userId] is null when the typed address matched no account. [reason] is a `LoginFailureReason` code,
     * [method] the way the person tried: `password` or `google`.
     */
    fun loginFailed(
        userId: UUID?,
        reason: String,
        method: String = PASSWORD,
    )

    companion object {
        const val PASSWORD = "password"
        const val GOOGLE = "google"
    }
}

class OutboxUserEventRecorder(
    private val outbox: OutboxStore,
    private val json: ObjectMapper,
    private val clock: Clock,
) : UserEventRecorder {
    override fun userDeleted(
        userId: UUID,
        at: Instant,
    ) {
        val id = UUID.randomUUID()
        outbox.add(id, ErasureEvents.USER_DELETED, json.writeValueAsString(UserDeleted(id, at, userId)), at)
    }

    override fun userRegistered(
        userId: UUID,
        method: String,
    ) = userEvent(IdentityEvents.REGISTERED, userId, method)

    override fun userVerified(
        userId: UUID,
        method: String,
    ) = userEvent(IdentityEvents.VERIFIED, userId, method)

    override fun loginFailed(
        userId: UUID?,
        reason: String,
        method: String,
    ) {
        val id = UUID.randomUUID()
        val now = clock.instant()
        outbox.add(id, IdentityEvents.LOGIN_FAILED, json.writeValueAsString(LoginFailed(id, now, userId, reason, method)), now)
    }

    private fun userEvent(
        subject: String,
        userId: UUID,
        method: String,
    ) {
        val id = UUID.randomUUID()
        val now = clock.instant()
        outbox.add(id, subject, json.writeValueAsString(UserEvent(id, now, userId, method)), now)
    }
}
