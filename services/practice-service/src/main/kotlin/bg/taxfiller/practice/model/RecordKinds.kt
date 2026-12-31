package bg.taxfiller.practice.model

import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLifecycle
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.util.UUID

/**
 * One practice record type: where it is stored, its state machine, who may change it. A new type is a new
 * implementation registered in the list of kinds (config), never a new branch in the services.
 */
interface RecordKind {
    /** The record `type` on the wire and in history lines (`client`, `entity`, ...). */
    val type: String

    /** Its table (one of [RecordTables.ALL]). */
    val table: String

    val machine: StateMachine<TransitionContext>
    val initialStatus: String

    /** Catalogue key needed to create, edit and delete it. */
    val writePermission: String

    /** False when the contract has no delete for the type (a client group is offboarded, never deleted). */
    val deletable: Boolean get() = true

    /** Fields the server fills; ignored when a client sends them. */
    val readOnlyFields: Set<String> get() = emptySet()

    /**
     * False for a record that belongs to no client group (the service catalogue): it is stored with `client_id = id`,
     * and the decision function sees it as a firm record without a client.
     */
    val clientScoped: Boolean get() = true

    /** `sort` keys this type's list accepts besides [RecordQuery.SORT_KEYS] (`expiresOn` for the registers). */
    val extraSortKeys: Set<String> get() = emptySet()

    /** The client group [record] belongs to, as the decision function sees it, or null for a firm-wide record. */
    fun clientOf(record: StoredRecord): UUID? = if (clientScoped) record.clientId else null

    /** Why the record itself no longer changes (its own status), or null. */
    fun ownLock(record: StoredRecord): RecordLock? = null

    /** Whether its moves still work under its own [lock] (a former client's take back, withdrawing a sent proposal). */
    fun movableWhileLocked(lock: RecordLock): Boolean = false

    /**
     * Machines the service moves records with outside `/transitions` (a signature provider's outcome, an event, a sweep):
     * the logic that makes those moves asks them, and `GET /v1/record-kinds` serves them with [machine]'s (AF52).
     */
    val otherMoves: List<StateMachine<*>> get() = emptyList()

    /** The lifecycle `GET /v1/record-kinds` serves: [machine] and [otherMoves], never a copy. */
    fun lifecycle(): RecordLifecycle = machine.lifecycle(initialStatus, otherMoves)
}

/** The tables of the record types; repositories accept no other names. */
object RecordTables {
    const val CLIENT_GROUP = "client_group"
    const val ENTITY = "entity"
    const val CONTACT = "contact"
    const val FACT = "fact"
    const val ASSIGNMENT = "assignment"
    const val SERVICE = "service"
    const val ENGAGEMENT = "engagement"
    const val PROPOSAL = "proposal"
    const val POA = "poa"
    const val KEP = "kep"
    const val INTAKE_FORM = "intake_form"
    const val PORTAL_ACCESS = "client_portal_access"
    const val LEAD = "lead"
    const val RELATED_PERSON = "related_person"
    val ALL =
        setOf(
            CLIENT_GROUP,
            ENTITY,
            CONTACT,
            FACT,
            ASSIGNMENT,
            SERVICE,
            ENGAGEMENT,
            PROPOSAL,
            POA,
            KEP,
            INTAKE_FORM,
            PORTAL_ACCESS,
            LEAD,
            RELATED_PERSON,
        )
}

/** Catalogue keys used here (contracts/permissions/catalogue.yaml). */
object PracticePermissions {
    const val CLIENT_READ = "client.read"
    const val CLIENT_WRITE = "client.write"
    const val CLIENT_ASSIGN = "client.assign"
    const val CLIENT_OFFBOARD = "client.offboard"
    const val CLIENT_RESTRICTED_READ = "client.restricted.read"
    const val FIRM_MANAGE = "firm.manage"
    const val PROPOSAL_WRITE = "proposal.write"
    const val POA_WRITE = "poa.write"
    const val PORTAL_SIGN = "portal.sign"
}

/**
 * Client group (demo `LIFE.grp`): prospect, client, leaving (handover), former. `prospect` becomes `client` when one
 * of its proposals is signed or an engagement of it starts (`ClientActivation`), never by hand. Offboarding asks for the
 * handover date; a former client is locked (`client_former`) until it is taken back. A prospect that comes to nothing is
 * closed as `lost` and may be reopened (V47); it is not locked.
 */
object ClientGroupKind : RecordKind {
    const val PROSPECT = "prospect"
    const val CLIENT = "client"
    const val LEAVING = "leaving"
    const val FORMER = "former"

    /** V47: a prospect that will not become a client; its AML file is kept for the legal period from then. */
    const val LOST = "lost"
    const val HANDOVER_DATE = "handoverDate"

    override val type = "client"
    override val table = RecordTables.CLIENT_GROUP
    override val initialStatus = PROSPECT
    override val writePermission = PracticePermissions.CLIENT_WRITE
    override val deletable = false
    override val readOnlyFields = setOf("leadId", "restricted", HANDOVER_DATE)

    private val tones =
        mapOf(
            PROSPECT to Tone.INFO,
            CLIENT to Tone.SUCCESS,
            LEAVING to Tone.WARNING,
            FORMER to Tone.NEUTRAL,
            LOST to Tone.NEUTRAL,
        )

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("offboard", setOf(CLIENT), LEAVING, PracticePermissions.CLIENT_OFFBOARD, listOf(HANDOVER_DATE)),
                Transition("handover", setOf(LEAVING), FORMER, PracticePermissions.CLIENT_OFFBOARD),
                Transition("takeback", setOf(FORMER), CLIENT, PracticePermissions.CLIENT_OFFBOARD),
                Transition("lose", setOf(PROSPECT), LOST, PracticePermissions.CLIENT_OFFBOARD),
                Transition("reopen", setOf(LOST), PROSPECT, PracticePermissions.CLIENT_OFFBOARD),
            ),
        )

    /** A prospect becomes a client when a proposal of it is signed or an engagement of it starts (`ClientActivation`). */
    val activation =
        StateMachine<Unit>(
            type,
            tones,
            listOf(Transition("activate", setOf(PROSPECT, LOST), CLIENT, PracticePermissions.CLIENT_WRITE, automatic = ACTIVATED_BY)),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(activation)

    private const val ACTIVATED_BY = "proposal.signed or engagement.started"

    override fun ownLock(record: StoredRecord): RecordLock? =
        if (record.status == FORMER) RecordLock(LockReason.CLIENT_FORMER, record.updatedAt) else null

    override fun movableWhileLocked(lock: RecordLock): Boolean = lock.reason == LockReason.CLIENT_FORMER
}

/** Company or person in a client group (demo `LIFE.ent`): active, dormant (no activity), closed. */
object EntityKind : RecordKind {
    override val type = "entity"
    override val table = RecordTables.ENTITY
    override val initialStatus = "active"
    override val writePermission = PracticePermissions.CLIENT_WRITE

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf("active" to Tone.SUCCESS, "dormant" to Tone.INFO, "closed" to Tone.NEUTRAL),
            listOf(
                Transition("dormant", setOf("active"), "dormant", PracticePermissions.CLIENT_WRITE),
                Transition("close", setOf("active", "dormant"), "closed", PracticePermissions.CLIENT_WRITE),
                Transition("reactivate", setOf("dormant"), "active", PracticePermissions.CLIENT_WRITE),
                Transition("reopen", setOf("closed"), "active", PracticePermissions.CLIENT_WRITE),
            ),
        )
}

/** A person the firm talks to, with roles per entity: active or inactive (left the company). */
object ContactKind : RecordKind {
    override val type = "contact"
    override val table = RecordTables.CONTACT
    override val initialStatus = "active"
    override val writePermission = PracticePermissions.CLIENT_WRITE

    /** AF56: the news consent is derived on read (`NewsConsentRules`), never written by a member. */
    override val readOnlyFields = setOf("newsConsent")

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf("active" to Tone.SUCCESS, "inactive" to Tone.NEUTRAL),
            listOf(
                Transition("deactivate", setOf("active"), "inactive", PracticePermissions.CLIENT_WRITE),
                Transition("activate", setOf("inactive"), "active", PracticePermissions.CLIENT_WRITE),
            ),
        )
}

/** A fact pinned on a client page: always `pinned`; unpinning deletes it. */
object FactKind : RecordKind {
    override val type = "fact"
    override val table = RecordTables.FACT
    override val initialStatus = "pinned"
    override val writePermission = PracticePermissions.CLIENT_WRITE
    override val readOnlyFields = setOf("pinnedBy")

    override val machine = StateMachine<TransitionContext>(type, mapOf("pinned" to Tone.INFO), emptyList())
}

/** Who works on a client group and whether it is restricted: one per client group, always `active`. */
object AssignmentKind : RecordKind {
    override val type = "assignment"
    override val table = RecordTables.ASSIGNMENT
    override val initialStatus = "active"
    override val writePermission = PracticePermissions.CLIENT_ASSIGN

    override val machine = StateMachine<TransitionContext>(type, mapOf("active" to Tone.SUCCESS), emptyList())
}

/** A service the firm offers (demo `LIFE.svc`): offered (`live`) or retired. Firm-wide, of no client group. */
object ServiceKind : RecordKind {
    const val LIVE = "live"
    const val RETIRED = "retired"

    override val type = "service"
    override val table = RecordTables.SERVICE
    override val initialStatus = LIVE
    override val writePermission = PracticePermissions.FIRM_MANAGE
    override val clientScoped = false

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(LIVE to Tone.SUCCESS, RETIRED to Tone.NEUTRAL),
            listOf(
                Transition("retire", setOf(LIVE), RETIRED, PracticePermissions.FIRM_MANAGE),
                Transition("offer", setOf(RETIRED), LIVE, PracticePermissions.FIRM_MANAGE),
            ),
        )
}

/** Entity x service x period x fee: active from its creation, ended with an end date. */
object EngagementKind : RecordKind {
    const val ACTIVE = "active"
    const val ENDED = "ended"
    const val END_DATE = "endDate"

    override val type = "engagement"
    override val table = RecordTables.ENGAGEMENT
    override val initialStatus = ACTIVE
    override val writePermission = PracticePermissions.CLIENT_WRITE
    override val readOnlyFields = setOf("proposalId")

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(ACTIVE to Tone.SUCCESS, ENDED to Tone.NEUTRAL),
            listOf(Transition("end", setOf(ACTIVE), ENDED, PracticePermissions.CLIENT_WRITE, listOf(END_DATE))),
        )
}

/**
 * Proposal and engagement letter (demo `LIFE.prop`): draft, sent, viewed, signed, declined, withdrawn, expired (AF32, the sweep). The firm's own
 * moves ([machine]) are withdraw, decline (the client said no) and reopen as a draft. Sending (`/send`) and what the
 * e-signature provider reports (viewed, signed, declined) are [commands], not transitions. Out for signature it is
 * locked (`proposal_sent`, it can still be withdrawn); signed, it never changes again (`proposal_signed`).
 */
object ProposalKind : RecordKind {
    const val DRAFT = "draft"
    const val SENT = "sent"
    const val VIEWED = "viewed"
    const val SIGNED = "signed"
    const val DECLINED = "declined"
    const val WITHDRAWN = "withdrawn"
    const val EXPIRED = "expired"
    const val SEND = "send"

    override val type = "proposal"
    override val table = RecordTables.PROPOSAL
    override val initialStatus = DRAFT
    override val writePermission = PracticePermissions.PROPOSAL_WRITE

    /** V44: the consumer information it was sent with (a private person), and when the person withdrew from the contract. */
    const val CONSUMER_INFORMATION_ID = "consumerInformationId"
    const val CONSUMER_WITHDRAWN_AT = "consumerWithdrawnAt"
    private val signingFields = setOf("total", "sentAt", "signedAt", "documentId", "contentHash", "viewedAt", "declineReason", "kind")
    override val readOnlyFields = signingFields + setOf(CONSUMER_INFORMATION_ID, CONSUMER_WITHDRAWN_AT)

    private val tones =
        mapOf(
            DRAFT to Tone.NEUTRAL,
            SENT to Tone.INFO,
            VIEWED to Tone.WARNING,
            SIGNED to Tone.SUCCESS,
            DECLINED to Tone.DANGER,
            WITHDRAWN to Tone.NEUTRAL,
            EXPIRED to Tone.NEUTRAL,
        )

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("withdraw", setOf(SENT, VIEWED), WITHDRAWN, PracticePermissions.PROPOSAL_WRITE),
                Transition("decline", setOf(SENT, VIEWED), DECLINED, PracticePermissions.PROPOSAL_WRITE),
                Transition("reopen", setOf(DECLINED, WITHDRAWN, EXPIRED), DRAFT, PracticePermissions.PROPOSAL_WRITE),
            ),
        )

    /**
     * `/send` (a member with `proposal.write`, checked before the handler) and the provider's outcomes (the signer's
     * right, `portal.sign`; the callback's signature stands for it). No guards: the context is empty. Only `send` is a
     * member's move; the rest are automatic (the provider reports, the client answers, the sweep expires).
     */
    val commands =
        StateMachine<Unit>(
            type,
            tones,
            listOf(
                Transition(SEND, setOf(DRAFT), SENT, PracticePermissions.PROPOSAL_WRITE),
                Transition("view", setOf(SENT), VIEWED, PracticePermissions.PORTAL_SIGN, automatic = SIGNATURE_OUTCOME),
                Transition("sign", setOf(SENT, VIEWED), SIGNED, PracticePermissions.PORTAL_SIGN, automatic = SIGNATURE_OUTCOME),
                Transition("refuse", setOf(SENT, VIEWED), DECLINED, PracticePermissions.PORTAL_SIGN, automatic = SIGNATURE_OUTCOME),
                Transition("expire", setOf(SENT, VIEWED), EXPIRED, PracticePermissions.PORTAL_SIGN, automatic = "proposal.validity_sweep"),
            ),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(commands)

    private const val SIGNATURE_OUTCOME = "e-signature provider or portal answer"

    override fun ownLock(record: StoredRecord): RecordLock? =
        when (record.status) {
            SENT, VIEWED -> RecordLock(LockReason.PROPOSAL_SENT, record.updatedAt)
            SIGNED -> RecordLock(LockReason.PROPOSAL_SIGNED, record.updatedAt)
            else -> null
        }

    override fun movableWhileLocked(lock: RecordLock): Boolean = lock.reason == LockReason.PROPOSAL_SENT
}

/** Every record type of the service, by type key (the `resource` of `@Requires`). */
class RecordKinds(
    kinds: List<RecordKind>,
) {
    private val byType = kinds.associateBy { it.type }

    fun of(type: String): RecordKind? = byType[type]

    /** Every kind in registration order (the record kinds endpoint, AF52). */
    val all: List<RecordKind> = kinds

    companion object {
        val ALL =
            RecordKinds(
                listOf(
                    ClientGroupKind,
                    EntityKind,
                    ContactKind,
                    FactKind,
                    AssignmentKind,
                    ServiceKind,
                    EngagementKind,
                    ProposalKind,
                    PoaKind,
                    KepKind,
                    IntakeFormKind,
                    PortalAccessKind,
                    LeadKind,
                    RelatedPersonKind,
                ),
            )
    }
}
