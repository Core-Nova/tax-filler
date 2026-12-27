package bg.taxfiller.messaging

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Events of practice-service (AX06, contracts/asyncapi/events.yaml): a client moved to another status, the members
 * who may see a client changed, an engagement started or ended, a proposal was sent or signed, a power of attorney was
 * signed, a portal contact's access changed. Stream `PRACTICE`, subjects `practice.>`; the firm services keep their
 * `client_access` (and portal access) projection from them, so they are kept 30 days like the member events. Ids and
 * status codes only, never a name.
 */
object PracticeEvents {
    const val STREAM = "PRACTICE"
    const val CLIENT_STATUS_CHANGED = "practice.client.status_changed.v1"
    const val CLIENT_ACCESS_CHANGED = "practice.client.access_changed.v1"
    const val ENGAGEMENT_CREATED = "practice.engagement.created.v1"
    const val ENGAGEMENT_ENDED = "practice.engagement.ended.v1"
    const val PROPOSAL_SENT = "practice.proposal.sent.v1"
    const val PROPOSAL_SIGNED = "practice.proposal.signed.v1"
    const val POA_SIGNED = "practice.poa.signed.v1"
    const val PORTAL_ACCESS_CHANGED = "practice.portal.access_changed.v1"

    /** Design (AX01): practice-service's expiry sweep is not built yet; insights-service already consumes them. */
    const val POA_EXPIRING = "practice.poa.expiring.v1"
    const val KEP_EXPIRING = "practice.kep.expiring.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("practice.>"), RETENTION)
}

/** Payload of `practice.client.status_changed.v1`. [actorId] is the person who acted (token `act.sub`, else `sub`). */
data class ClientStatusChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val clientId: UUID,
    val from: String,
    val to: String,
)

/**
 * Payload of `practice.client.access_changed.v1`: [memberIds] are the account ids (token `sub`) assigned to the client
 * after the change; when [restricted], only they (and roles holding `client.restricted.read`) may see it. [leadId] is
 * the lead among them.
 */
data class ClientAccessChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val clientId: UUID,
    val restricted: Boolean,
    val memberIds: List<String>,
    /** The assignment's lead (account id), for whom a client's messages wait; null after the assignment was deleted (AF05). */
    val leadId: String? = null,
    /**
     * The assignment's backup (account id), who takes the client's messages when the lead left the firm or is away with
     * no cover (AF04); null without one or after the assignment was deleted. Added as a minor, additive change.
     */
    val backupId: String? = null,
)

/**
 * Payload of `practice.engagement.created.v1` and `practice.engagement.ended.v1`: [period] is the period code the
 * engagement starts (created) or ends (ended) in, after the service's recurrence: `2026`, `2026-Q1` or `2026-03`.
 * [actorId] is null when the provider's callback or the system acted.
 *
 * Added for the recurring work (TX04, minor and additive, absent in older events): the client group, the engagement's own dates
 * ([endsOn] only when it ended) and [singlePeriod], true for one that names its period (AF59: a personal return's tax year).
 */
data class EngagementChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val engagementId: UUID,
    val entityId: UUID,
    val serviceKey: String,
    val period: String,
    val clientId: UUID? = null,
    val startsOn: LocalDate? = null,
    val endsOn: LocalDate? = null,
    val singlePeriod: Boolean = false,
)

/** Payload of `practice.proposal.sent.v1` (ids only). */
data class ProposalChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val proposalId: UUID,
    val clientId: UUID,
)

/** One engagement a signed proposal made: what work-service needs to make its job (ids and codes only). */
data class SignedEngagement(
    val engagementId: UUID,
    val entityId: UUID,
    val serviceKey: String,
    val period: String,
)

/**
 * Payload of `practice.proposal.signed.v1`: the proposal, its client group and [engagements], the engagements the
 * signature made (work-service makes one job per engagement from them, AX07). A payload without the list (published
 * before AX07) reads as empty.
 */
data class ProposalSigned(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val proposalId: UUID,
    val clientId: UUID,
    val engagements: List<SignedEngagement> = emptyList(),
)

/** Payload of `practice.poa.signed.v1`: the client signed the power of attorney (ids only). */
data class PoaSigned(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val poaId: UUID,
    val clientId: UUID,
)

/**
 * Payload of `practice.portal.access_changed.v1`: the state of one portal access after the change. When [active], the
 * identity account [accountId] (token `sub` of the contact) may use client group [clientId] with [rights] (`sign`,
 * `pay`, `upload`, `approve`) on [entityIds] (empty: all of the group); otherwise (invited, removed, deleted) it gives
 * no access. Consumers replace what they kept for [portalAccessId]. [status] says which state it is in (`invited`,
 * `active`, `removed`, `deleted`); null in a payload published before the field existed.
 */
data class PortalAccessChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val portalAccessId: UUID,
    val clientId: UUID,
    val contactId: UUID,
    val accountId: String?,
    val active: Boolean,
    val rights: List<String>,
    val entityIds: List<UUID>,
    val status: String? = null,
)

/** Payload of `practice.poa.expiring.v1` (design, AX01; not published yet): the power of attorney expires [expiresOn]. */
data class PoaExpiring(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val poaId: UUID,
    val clientId: UUID,
    val expiresOn: LocalDate,
)

/** Payload of `practice.kep.expiring.v1` (design, AX01; not published yet): the КЕП expires [expiresOn]. */
data class KepExpiring(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String?,
    val kepId: UUID,
    val clientId: UUID,
    val expiresOn: LocalDate,
)
