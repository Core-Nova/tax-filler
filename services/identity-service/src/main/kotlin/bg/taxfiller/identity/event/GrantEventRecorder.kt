package bg.taxfiller.identity.event

import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.messaging.GrantCreated
import bg.taxfiller.messaging.GrantEvents
import bg.taxfiller.messaging.GrantRevoked
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/**
 * Records the grant events (`identity.grant.created.v1`, `identity.grant.revoked.v1`) in the caller's transaction
 * through identity's outbox, so a rolled-back change announces nothing and a committed one is announced at least once.
 * Ids, scopes, years, times and who holds the grant (`granteeKind`: `accountant` or `firm`, AX04) only.
 */
interface GrantEventRecorder {
    fun created(grant: DelegationGrant)

    /** The grant ended: [reason] is a `GrantEndReason` code, [by] the person who ended it (null on expiry). */
    fun ended(
        grant: DelegationGrant,
        reason: String,
        by: UUID?,
    )
}

class OutboxGrantEventRecorder(
    private val outbox: OutboxStore,
    private val json: ObjectMapper,
    private val clock: Clock,
) : GrantEventRecorder {
    override fun created(grant: DelegationGrant) {
        val id = UUID.randomUUID()
        val now = clock.instant()
        val payload =
            GrantCreated(
                eventId = id,
                occurredAt = now,
                grantId = grant.id,
                clientUserId = grant.clientUserId,
                accountantUserId = grant.accountantUserId,
                scopes = grant.terms.scopes.sorted(),
                taxYears = grant.terms.taxYears.sorted(),
                countries = grant.terms.countries.sorted(),
                expiresAt = grant.terms.expiresAt,
                granteeKind = grant.granteeKind.code,
            )
        outbox.add(id, GrantEvents.CREATED, json.writeValueAsString(payload), now)
    }

    override fun ended(
        grant: DelegationGrant,
        reason: String,
        by: UUID?,
    ) {
        val id = UUID.randomUUID()
        val now = clock.instant()
        val payload =
            GrantRevoked(
                eventId = id,
                occurredAt = now,
                grantId = grant.id,
                clientUserId = grant.clientUserId,
                accountantUserId = grant.accountantUserId,
                reason = reason,
                revokedBy = by,
                expiresAt = grant.terms.expiresAt,
                granteeKind = grant.granteeKind.code,
            )
        outbox.add(id, GrantEvents.REVOKED, json.writeValueAsString(payload), now)
    }
}
