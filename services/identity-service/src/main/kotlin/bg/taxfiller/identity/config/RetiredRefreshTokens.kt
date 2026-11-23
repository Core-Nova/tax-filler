package bg.taxfiller.identity.config

import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

/**
 * Remembers which refresh tokens were already rotated away and to which authorization (the session family)
 * they belonged, so that presenting one again can be told apart from presenting a token nobody ever issued.
 * A token presented again within a short grace window after its rotation is a race between two callers, not a theft:
the caller is refused but the session stays. Only a SHA-256 of the value is kept, and an entry disappears when the token would have expired anyway.
 * Like the authorization store it is in memory and lost on restart.
 */
class RetiredRefreshTokens(
    private val clock: Clock,
    private val grace: Duration = Duration.ofSeconds(10),
) {
    private class Entry(
        val authorizationId: String,
        val until: Instant,
        val retiredAt: Instant,
    )

    private val byHash = ConcurrentHashMap<String, Entry>()

    fun retire(
        tokenValue: String,
        authorizationId: String,
        until: Instant,
    ) {
        purgeExpired()
        byHash[hash(tokenValue)] = Entry(authorizationId, until, clock.instant())
    }

    /** A rotated token seen again: the authorization it belonged to, and whether it is still inside the grace window after its rotation. */
    class Reuse(
        val authorizationId: String,
        val withinGrace: Boolean,
    )

    /** The reuse of a rotated token, or null if the token is unknown or its time is up. */
    fun reuseOf(tokenValue: String): Reuse? {
        val now = clock.instant()
        val entry = byHash[hash(tokenValue)]?.takeIf { it.until.isAfter(now) } ?: return null
        return Reuse(entry.authorizationId, now < entry.retiredAt.plus(grace))
    }

    /** Drops everything remembered for an authorization that has ended. */
    fun forget(authorizationId: String) {
        byHash.values.removeIf { it.authorizationId == authorizationId }
    }

    private fun purgeExpired() {
        val now = clock.instant()
        byHash.values.removeIf { !it.until.isAfter(now) }
    }

    private fun hash(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).joinToString("") { "%02x".format(it) }
}
