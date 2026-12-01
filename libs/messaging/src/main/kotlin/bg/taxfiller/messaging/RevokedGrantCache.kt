package bg.taxfiller.messaging

import bg.taxfiller.security.authz.RevokedGrants
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.math.BigDecimal
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

/**
 * The grants revoked since their delegated tokens were issued (PV11), as the decision function reads them
 * ([RevokedGrants], fed to `PermissionGuard`). An entry is kept until the grant's planned end (after it the decision
 * refuses the grant anyway) and never longer than [maxKeep] after the revocation (tokens live 5 minutes). Held in
 * memory per instance; [RevokedGrantFeed] fills it from `identity.grant.revoked.v1` and replays a window on start.
 */
class RevokedGrantCache(
    private val clock: Clock,
    private val maxKeep: Duration = MAX_KEEP,
) : RevokedGrants {
    private val until = ConcurrentHashMap<String, Instant>()

    /** Remembers [grantId] as revoked at [occurredAt]; an entry that no longer matters is not kept. */
    fun record(
        grantId: String,
        occurredAt: Instant,
        expiresAt: Instant?,
    ) {
        val cap = occurredAt.plus(maxKeep)
        val keep = if (expiresAt != null && expiresAt.isBefore(cap)) expiresAt else cap
        if (!keep.isAfter(clock.instant())) return
        until.merge(grantId, keep) { a, b -> if (a.isAfter(b)) a else b }
    }

    /** Records the payload of `identity.grant.revoked.v1`; false when it is not one (nothing is recorded). */
    fun recordEvent(data: ByteArray): Boolean {
        val revoked = decode(data) ?: return false
        record(revoked.grantId, revoked.occurredAt, revoked.expiresAt)
        return true
    }

    /** The ids still revoked now; ended entries are dropped on the way. */
    override fun ids(): Set<String> {
        val now = clock.instant()
        until.entries.removeIf { !it.value.isAfter(now) }
        return until.keys.toSet()
    }

    private data class Revocation(
        val grantId: String,
        val occurredAt: Instant,
        val expiresAt: Instant?,
    )

    companion object {
        /** The longest an entry is kept after the revocation, whatever the grant's end says. */
        val MAX_KEEP: Duration = Duration.ofHours(24)

        private const val NANO_DIGITS = 9
        private val json = ObjectMapper()

        private fun decode(data: ByteArray): Revocation? {
            val node = runCatching { json.readTree(data) }.getOrNull() ?: return null
            val grantId =
                node
                    .get("grantId")
                    ?.takeIf { it.isTextual }
                    ?.asText()
                    ?.takeIf { it.isNotBlank() } ?: return null
            val occurredAt = instantOf(node.get("occurredAt")) ?: return null
            return Revocation(grantId, occurredAt, instantOf(node.get("expiresAt")))
        }

        /** ISO-8601 text, or seconds since the epoch (Jackson's numeric form of an `Instant`). */
        private fun instantOf(node: JsonNode?): Instant? =
            when {
                node == null || node.isNull -> null
                node.isTextual -> runCatching { Instant.parse(node.asText()) }.getOrNull()
                node.isNumber -> secondsToInstant(node.decimalValue())
                else -> null
            }

        private fun secondsToInstant(seconds: BigDecimal): Instant {
            val whole = seconds.toBigInteger().toLong()
            val nanos = seconds.subtract(BigDecimal(whole)).movePointRight(NANO_DIGITS).toLong()
            return Instant.ofEpochSecond(whole, nanos)
        }
    }
}
