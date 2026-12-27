package bg.taxfiller.practice.event

import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.EngagementChanged
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.NotifyRequested
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.messaging.PoaSigned
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.ProposalChanged
import bg.taxfiller.messaging.ProposalSigned
import bg.taxfiller.messaging.SearchDocChanged
import bg.taxfiller.messaging.SearchEvents
import bg.taxfiller.messaging.SignedEngagement
import bg.taxfiller.records.PortalGrant
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** What an engagement event names: the engagement, its entity and service, and the period code it starts or ends in. */
data class EngagementFacts(
    val engagementId: UUID,
    val entityId: UUID,
    val serviceKey: String,
    val period: String,
    val scope: EngagementScope? = null,
)

/** Whose an engagement is and when (TX04): the client group, its start and, once ended, its end, and whether it is for its period only. */
data class EngagementScope(
    val clientId: UUID,
    val startsOn: LocalDate?,
    val endsOn: LocalDate?,
    val singlePeriod: Boolean,
)

/**
 * What `practice.client.access_changed.v1` says about a client after an assignment changed: who may see it, the lead
 * and (AF04) the backup.
 */
data class AccessFacts(
    val restricted: Boolean,
    val memberIds: List<String>,
    val leadId: String?,
    val backupId: String? = null,
)

/**
 * Records practice-service's events in the caller's transaction through its outbox; the relay publishes them with the
 * event id as the message id. Ids and status codes only: never a name, an e-mail, an amount or a note. [actorId] is
 * the member who acted (token `act.sub`, else `sub`), or null when the provider's callback or the system did.
 */
interface PracticeEventRecorder {
    fun clientStatusChanged(
        firmId: UUID,
        actorId: String?,
        clientId: UUID,
        from: String,
        to: String,
    )

    fun clientAccessChanged(
        firmId: UUID,
        actorId: String,
        clientId: UUID,
        access: AccessFacts,
    )

    fun engagementCreated(
        firmId: UUID,
        actorId: String?,
        facts: EngagementFacts,
    )

    fun engagementEnded(
        firmId: UUID,
        actorId: String?,
        facts: EngagementFacts,
    )

    fun proposalSent(
        firmId: UUID,
        actorId: String?,
        proposalId: UUID,
        clientId: UUID,
    )

    /** A signed proposal and the engagements the signature made (work-service makes their jobs). */
    fun proposalSigned(
        firmId: UUID,
        actorId: String?,
        proposalId: UUID,
        clientId: UUID,
        engagements: List<EngagementFacts>,
    )

    fun poaSigned(
        firmId: UUID,
        actorId: String?,
        poaId: UUID,
        clientId: UUID,
    )

    /**
     * A portal access after a change: its rights ([grant], active or not), [status] (`deleted` when it is gone) and
     * [origin] (AF56: `invitation`, or `self_signup` for one a public-page sign-up made).
     */
    @Suppress("LongParameterList") // one parameter per fact of the payload
    fun portalAccessChanged(
        firmId: UUID,
        actorId: String?,
        contactId: UUID,
        grant: PortalGrant,
        status: String,
        origin: String = ORIGIN_INVITATION,
    )

    /** AF56: a public-page sign-up became a prospect with a lead and portal access (`practice.client.self_signed_up.v1`, ids only). */
    fun clientSelfSignedUp(
        firmId: UUID,
        facts: SelfSignedUpFacts,
    )

    /** The command `notify.requested` (AF33: an expiring power of attorney or KEP); [recipientIds] are account ids of one [recipientAudience] (V27, `member` or `contact`, the key's), [refs] ids only. */
    fun notifyRequested(
        firmId: UUID,
        eventKey: String,
        recipientIds: List<String>,
        refs: Map<String, String>,
        recipientAudience: String,
    )

    /** What a record is called now, for the global search (AX12): its `label` is the name as practice shows it, never a sealed field. */
    fun searchDocUpserted(
        firmId: UUID,
        actorId: String?,
        doc: SearchDocFacts,
    )

    /** A record was deleted: the search forgets its label. */
    fun searchDocRemoved(
        firmId: UUID,
        actorId: String?,
        doc: SearchDocFacts,
    )

    companion object {
        /** `origin` of a portal access a member's invitation made (also every access made before AF56). */
        const val ORIGIN_INVITATION = "invitation"

        /** `origin` of a portal access a public-page sign-up made (AF56). */
        const val ORIGIN_SELF_SIGNUP = "self_signup"
    }
}

/** What `practice.client.self_signed_up.v1` names: the prospect, its lead and the portal access the sign-up made. */
data class SelfSignedUpFacts(
    val clientId: UUID,
    val leadId: UUID,
    val portalAccessId: UUID,
)

/** Payload of `practice.client.self_signed_up.v1` (AF56): ids only; the system acted (`actorId` `system`). */
data class ClientSelfSignedUp(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String,
    val clientId: UUID,
    val leadId: UUID,
    val portalAccessId: UUID,
    val source: String,
)

/** One searchable record: type (`client`, `entity`, `person`), id, client group, state code and its label (upserted only). */
data class SearchDocFacts(
    val docType: String,
    val docId: UUID,
    val clientId: UUID,
    val state: String?,
    val label: String?,
)

class OutboxPracticeEventRecorder(
    private val outbox: OutboxWriter,
    private val json: ObjectMapper,
    private val clock: Clock,
) : PracticeEventRecorder {
    override fun clientStatusChanged(
        firmId: UUID,
        actorId: String?,
        clientId: UUID,
        from: String,
        to: String,
    ) {
        val id = UUID.randomUUID()
        add(id, PracticeEvents.CLIENT_STATUS_CHANGED, ClientStatusChanged(id, clock.instant(), firmId, actorId, clientId, from, to))
    }

    override fun clientAccessChanged(
        firmId: UUID,
        actorId: String,
        clientId: UUID,
        access: AccessFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            ClientAccessChanged(
                id,
                clock.instant(),
                firmId,
                actorId,
                clientId,
                access.restricted,
                access.memberIds,
                access.leadId,
                access.backupId,
            )
        add(id, PracticeEvents.CLIENT_ACCESS_CHANGED, payload)
    }

    override fun engagementCreated(
        firmId: UUID,
        actorId: String?,
        facts: EngagementFacts,
    ) = engagement(PracticeEvents.ENGAGEMENT_CREATED, firmId, actorId, facts)

    override fun engagementEnded(
        firmId: UUID,
        actorId: String?,
        facts: EngagementFacts,
    ) = engagement(PracticeEvents.ENGAGEMENT_ENDED, firmId, actorId, facts)

    override fun proposalSent(
        firmId: UUID,
        actorId: String?,
        proposalId: UUID,
        clientId: UUID,
    ) = proposal(PracticeEvents.PROPOSAL_SENT, firmId, actorId, proposalId, clientId)

    override fun proposalSigned(
        firmId: UUID,
        actorId: String?,
        proposalId: UUID,
        clientId: UUID,
        engagements: List<EngagementFacts>,
    ) {
        val id = UUID.randomUUID()
        val lines = engagements.map { SignedEngagement(it.engagementId, it.entityId, it.serviceKey, it.period) }
        add(id, PracticeEvents.PROPOSAL_SIGNED, ProposalSigned(id, clock.instant(), firmId, actorId, proposalId, clientId, lines))
    }

    override fun poaSigned(
        firmId: UUID,
        actorId: String?,
        poaId: UUID,
        clientId: UUID,
    ) {
        val id = UUID.randomUUID()
        add(id, PracticeEvents.POA_SIGNED, PoaSigned(id, clock.instant(), firmId, actorId, poaId, clientId))
    }

    @Suppress("LongParameterList") // one parameter per fact of the payload
    override fun portalAccessChanged(
        firmId: UUID,
        actorId: String?,
        contactId: UUID,
        grant: PortalGrant,
        status: String,
        origin: String,
    ) {
        val id = UUID.randomUUID()
        val payload =
            PortalAccessChanged(
                id,
                clock.instant(),
                firmId,
                actorId,
                grant.accessId,
                grant.clientId,
                contactId,
                grant.accountSub,
                grant.active,
                grant.rights.sorted(),
                grant.entityIds.sorted(),
                status,
            )
        val body = json.valueToTree<ObjectNode>(payload).put(ORIGIN, origin)
        add(id, PracticeEvents.PORTAL_ACCESS_CHANGED, body)
    }

    override fun clientSelfSignedUp(
        firmId: UUID,
        facts: SelfSignedUpFacts,
    ) {
        val id = UUID.randomUUID()
        val payload =
            ClientSelfSignedUp(id, clock.instant(), firmId, SYSTEM, facts.clientId, facts.leadId, facts.portalAccessId, SOURCE_PUBLIC_PAGE)
        add(id, CLIENT_SELF_SIGNED_UP, payload)
    }

    override fun searchDocUpserted(
        firmId: UUID,
        actorId: String?,
        doc: SearchDocFacts,
    ) = searchDoc(SearchEvents.DOC_UPSERTED, firmId, actorId, doc)

    override fun searchDocRemoved(
        firmId: UUID,
        actorId: String?,
        doc: SearchDocFacts,
    ) = searchDoc(SearchEvents.DOC_REMOVED, firmId, actorId, doc.copy(label = null))

    private fun searchDoc(
        subject: String,
        firmId: UUID,
        actorId: String?,
        doc: SearchDocFacts,
    ) {
        val id = UUID.randomUUID()
        val label = doc.label?.take(MAX_LABEL)
        add(id, subject, SearchDocChanged(id, clock.instant(), firmId, actorId, doc.docType, doc.docId, doc.clientId, doc.state, label))
    }

    private fun engagement(
        subject: String,
        firmId: UUID,
        actorId: String?,
        facts: EngagementFacts,
    ) {
        val id = UUID.randomUUID()
        val scope = facts.scope
        val payload =
            EngagementChanged(
                id,
                clock.instant(),
                firmId,
                actorId,
                facts.engagementId,
                facts.entityId,
                facts.serviceKey,
                facts.period,
                scope?.clientId,
                scope?.startsOn,
                scope?.endsOn,
                scope?.singlePeriod == true,
            )
        add(id, subject, payload)
    }

    private fun proposal(
        subject: String,
        firmId: UUID,
        actorId: String?,
        proposalId: UUID,
        clientId: UUID,
    ) {
        val id = UUID.randomUUID()
        add(id, subject, ProposalChanged(id, clock.instant(), firmId, actorId, proposalId, clientId))
    }

    override fun notifyRequested(
        firmId: UUID,
        eventKey: String,
        recipientIds: List<String>,
        refs: Map<String, String>,
        recipientAudience: String,
    ) {
        val id = UUID.randomUUID()
        val payload = NotifyRequested(id, clock.instant(), firmId, null, eventKey, recipientIds, refs, recipientAudience)
        outbox.add(id, NotifyContract.REQUESTED, json.writeValueAsString(payload), clock.instant())
    }

    private fun add(
        id: UUID,
        subject: String,
        payload: Any,
    ) = outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())

    companion object {
        /** AF56: the subject of [ClientSelfSignedUp] on stream `PRACTICE` (libs/messaging has no constant for it yet). */
        const val CLIENT_SELF_SIGNED_UP = "practice.client.self_signed_up.v1"
        private const val MAX_LABEL = 200
        private const val ORIGIN = "origin"
        private const val SYSTEM = "system"
        private const val SOURCE_PUBLIC_PAGE = "public_page"
    }
}
