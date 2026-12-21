package bg.taxfiller.messaging

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Delegation grant events of identity-service (PV10, contracts/asyncapi/events.yaml): a grant was created, or it ended
 * (revoked by the client or the accountant, or expired). Stream `GRANTS`, subjects `identity.grant.>`; services keep a
 * revoked-grant cache from the revoked event (PV11), so it is kept longer than the 5-minute tokens it cuts short.
 */
object GrantEvents {
    const val STREAM = "GRANTS"
    const val CREATED = "identity.grant.created.v1"
    const val REVOKED = "identity.grant.revoked.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("identity.grant.>"), RETENTION)
}

/** Why a grant ended: [REVOKED] by a person (see `revokedBy`), [EXPIRED] by the clock (the expiry job). */
object GrantEndReason {
    const val REVOKED = "revoked"
    const val EXPIRED = "expired"
}

/**
 * Who holds a grant (AX04): [ACCOUNTANT], a person acting for the client on their own; [FIRM], the whole firm, used by
 * its working members (`accountantUserId` is then the member who accepted it). Optional on the grant events (left out
 * of the JSON when null) and absent in events written before it existed: a consumer reads absent as unknown, not as
 * either kind.
 */
object GranteeKinds {
    const val ACCOUNTANT = "accountant"
    const val FIRM = "firm"
}

/**
 * Payload of `identity.grant.created.v1`: ids, scopes, years, countries, the end and [granteeKind] ([GranteeKinds];
 * null only in events written before it existed). No name or address.
 */
data class GrantCreated(
    val eventId: UUID,
    val occurredAt: Instant,
    val grantId: UUID,
    val clientUserId: UUID,
    val accountantUserId: UUID,
    val scopes: List<String>,
    val taxYears: List<Int>,
    val countries: List<String>,
    val expiresAt: Instant,
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    val granteeKind: String? = null,
)

/**
 * Payload of `identity.grant.revoked.v1`: the grant ended at [occurredAt] for [reason] ([GrantEndReason]);
 * [revokedBy] is the person who ended it (null on expiry). [expiresAt] is the grant's planned end, so a cache knows
 * when the entry stops mattering (tokens carry `grant_exp` anyway). [granteeKind] as on [GrantCreated].
 */
data class GrantRevoked(
    val eventId: UUID,
    val occurredAt: Instant,
    val grantId: UUID,
    val clientUserId: UUID,
    val accountantUserId: UUID,
    val reason: String,
    val revokedBy: UUID?,
    val expiresAt: Instant,
    @get:JsonInclude(JsonInclude.Include.NON_NULL)
    val granteeKind: String? = null,
)
