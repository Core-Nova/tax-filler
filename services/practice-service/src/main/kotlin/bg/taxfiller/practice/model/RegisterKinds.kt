package bg.taxfiller.practice.model

import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.util.UUID

/**
 * Power of attorney (demo `LIFE.poa`): prepared (`draft`), with the client to sign (`signing`), signed, registered with
 * the authority (`active`), renewal with the client (`renewing`), revoked (V45: from every status after `draft`). V45: the
 * client's online approval of the full text is not a signature, so the power stays `signing` with [APPROVED_AT]. Signing and registering take their date as
 * input (default today); a renewal takes the new expiry. Whether a power of attorney must carry a qualified electronic
 * signature (or a notary's certification) for the authority it is given to is `[verify]`: the firm records what was
 * done, the service decides nothing about it.
 */
object PoaKind : RecordKind {
    const val DRAFT = "draft"
    const val SIGNING = "signing"
    const val SIGNED = "signed"
    const val ACTIVE = "active"
    const val RENEWING = "renewing"
    const val REVOKED = "revoked"
    const val SIGNED_ON = "signedOn"
    const val REGISTERED_ON = "registeredOn"
    const val EXPIRES_ON = "expiresOn"

    override val type = "poa"
    override val table = RecordTables.POA
    override val initialStatus = DRAFT
    override val writePermission = PracticePermissions.POA_WRITE
    override val extraSortKeys = setOf(EXPIRES_ON)

    /** AF59: the proposal it was drafted with, set by the server. */
    const val PROPOSAL_ID = "proposalId"

    /** V45, set by the server: the client approved the full text; withdrew the power; it was prepared again. */
    const val APPROVED_AT = "approvedAt"
    const val WITHDRAWN_AT = "withdrawnAt"
    const val PREPARED_AT = "preparedAt"
    override val readOnlyFields = setOf(PROPOSAL_ID, APPROVED_AT, WITHDRAWN_AT, PREPARED_AT)

    /** The key of the client's own move ([clientMoves]). */
    const val WITHDRAW = "withdraw"

    private val tones =
        mapOf(
            DRAFT to Tone.NEUTRAL,
            SIGNING to Tone.WARNING,
            SIGNED to Tone.INFO,
            ACTIVE to Tone.SUCCESS,
            RENEWING to Tone.WARNING,
            REVOKED to Tone.NEUTRAL,
        )

    /** V45: a power the client may still withdraw, or the firm revoke because the client told it so. */
    private val GIVEN = setOf(SIGNING, SIGNED, ACTIVE, RENEWING)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("send", setOf(DRAFT), SIGNING, PracticePermissions.POA_WRITE),
                Transition("sign", setOf(SIGNING), SIGNED, PracticePermissions.POA_WRITE, listOf(SIGNED_ON)),
                Transition("register", setOf(SIGNED), ACTIVE, PracticePermissions.POA_WRITE, listOf(REGISTERED_ON)),
                Transition("renew", setOf(ACTIVE), RENEWING, PracticePermissions.POA_WRITE),
                Transition("renewed", setOf(RENEWING), ACTIVE, PracticePermissions.POA_WRITE, listOf(SIGNED_ON, EXPIRES_ON)),
                Transition("revoke", GIVEN, REVOKED, PracticePermissions.POA_WRITE),
                Transition("prepare", setOf(REVOKED), DRAFT, PracticePermissions.POA_WRITE),
            ),
        )

    private const val CLIENT_WITHDRAWAL = "the client's withdrawal in the portal"

    /** V45: the client withdraws in the portal, at any time (`PortalPoaService`); no member makes this move. */
    val clientMoves =
        StateMachine<Unit>(
            type,
            tones,
            listOf(Transition(WITHDRAW, GIVEN, REVOKED, PracticePermissions.PORTAL_SIGN, automatic = CLIENT_WITHDRAWAL)),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(clientMoves)
}

/**
 * A KEP (qualified electronic signature) certificate of a member or of a contact (demo `LIFE.kep`): valid, renewal
 * ordered; installing the new certificate takes its expiry. One per holder. A member's certificate belongs to no
 * client group (stored with `client_id = id`); a contact's belongs to the contact's group, so a restricted client
 * hides it too.
 */
object KepKind : RecordKind {
    const val VALID = "valid"
    const val ORDERED = "ordered"
    const val EXPIRES_ON = "expiresOn"

    override val type = "kep"
    override val table = RecordTables.KEP
    override val initialStatus = VALID
    override val writePermission = PracticePermissions.POA_WRITE
    override val extraSortKeys = setOf(EXPIRES_ON)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(VALID to Tone.SUCCESS, ORDERED to Tone.WARNING),
            listOf(
                Transition("order", setOf(VALID), ORDERED, PracticePermissions.POA_WRITE),
                Transition("install", setOf(ORDERED), VALID, PracticePermissions.POA_WRITE, listOf(EXPIRES_ON)),
            ),
        )

    override fun clientOf(record: StoredRecord): UUID? = record.clientId.takeIf { it != record.id }
}

/**
 * An intake form and its answers: draft, sent to the client, submitted. Sending sets `sentAt`, submitting
 * `submittedAt`; a sent form can be recalled to a draft and a submitted one reopened (sent again).
 */
object IntakeFormKind : RecordKind {
    const val DRAFT = "draft"
    const val SENT = "sent"
    const val SUBMITTED = "submitted"

    override val type = "intake_form"
    override val table = RecordTables.INTAKE_FORM
    override val initialStatus = DRAFT
    override val writePermission = PracticePermissions.CLIENT_WRITE
    override val readOnlyFields = setOf("sentAt", "submittedAt")

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(DRAFT to Tone.NEUTRAL, SENT to Tone.INFO, SUBMITTED to Tone.SUCCESS),
            listOf(
                Transition("send", setOf(DRAFT), SENT, PracticePermissions.CLIENT_WRITE),
                Transition("recall", setOf(SENT), DRAFT, PracticePermissions.CLIENT_WRITE),
                Transition("submit", setOf(SENT), SUBMITTED, PracticePermissions.CLIENT_WRITE),
                Transition("reopen", setOf(SUBMITTED), SENT, PracticePermissions.CLIENT_WRITE),
            ),
        )
}

/**
 * Portal access (demo `LIFE.contact`): a contact invited to the client portal, using it (`active`, linked to their
 * identity account), or without access (`removed`). Only an active access with an account gives portal rights (the
 * decision function's `portalAccess`). No member moves an access to `active`: the [INVITE] command sends the contact an
 * invitation, and their own acceptance (`identity.firm.contact_joined.v1`) activates it. An invite can be withdrawn
 * (removed) before it is accepted, and a removed person invited again.
 */
object PortalAccessKind : RecordKind {
    const val INVITED = "invited"
    const val ACTIVE = "active"
    const val REMOVED = "removed"
    const val ACCOUNT_ID = "accountId"
    const val INVITATION_ID = "invitationId"
    const val INVITED_AT = "invitedAt"
    const val CONTACT_ID = "contactId"

    /** AF56: `invitation` (absent) or `self_signup`, set by the server. */
    const val ORIGIN = "origin"

    /** The command that sends the invitation mail. */
    const val INVITE = "invite"

    override val type = "portal_access"
    override val table = RecordTables.PORTAL_ACCESS
    override val initialStatus = INVITED
    override val writePermission = PracticePermissions.CLIENT_WRITE
    override val readOnlyFields = setOf(ACCOUNT_ID, INVITATION_ID, INVITED_AT, ORIGIN)

    private val tones = mapOf(INVITED to Tone.INFO, ACTIVE to Tone.SUCCESS, REMOVED to Tone.NEUTRAL)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            tones,
            listOf(
                Transition("remove", setOf(INVITED, ACTIVE), REMOVED, PracticePermissions.CLIENT_WRITE),
                Transition("reinvite", setOf(REMOVED), INVITED, PracticePermissions.CLIENT_WRITE),
            ),
        )

    /** The contact joins (their acceptance activates the access); a left contact or client group removes it. */
    val automatic =
        StateMachine<Unit>(
            type,
            tones,
            listOf(
                Transition("join", setOf(INVITED), ACTIVE, PracticePermissions.CLIENT_WRITE, automatic = "identity.firm.contact_joined.v1"),
                Transition(
                    "contact_left",
                    setOf(INVITED, ACTIVE),
                    REMOVED,
                    PracticePermissions.CLIENT_WRITE,
                    automatic = "contact.deactivated or client.former",
                ),
            ),
            isSystem = { true },
        )

    override val otherMoves get() = listOf(automatic)
}

/**
 * A prospect in the firm's pipeline (AF39, flag `firm.crm`): new, contacted, proposal sent, won or lost. Won makes a
 * client group (a prospect there, which a signed proposal or an engagement activates); lost asks for a reason and can be
 * reopened. Firm-wide: it belongs to no client group until it is won, so it is stored with `client_id = id`.
 */
object LeadKind : RecordKind {
    const val NEW = "new"
    const val CONTACTED = "contacted"
    const val PROPOSAL_SENT = "proposal_sent"
    const val WON = "won"
    const val LOST = "lost"
    const val LOST_REASON = "lostReason"
    const val CLIENT_ID = "clientId"

    /** AF56: where a lead came from (`{kind: public_page, pageVersion}`), set by the server. */
    const val ORIGIN = "origin"

    override val type = "lead"
    override val table = RecordTables.LEAD
    override val initialStatus = NEW
    override val writePermission = PracticePermissions.CLIENT_WRITE
    override val clientScoped = false
    override val readOnlyFields = setOf(LOST_REASON, CLIENT_ID, ORIGIN)

    private val open = setOf(NEW, CONTACTED, PROPOSAL_SENT)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(NEW to Tone.INFO, CONTACTED to Tone.INFO, PROPOSAL_SENT to Tone.WARNING, WON to Tone.SUCCESS, LOST to Tone.NEUTRAL),
            listOf(
                Transition("reset", setOf(CONTACTED, PROPOSAL_SENT, LOST), NEW, PracticePermissions.CLIENT_WRITE),
                Transition("contact", setOf(NEW, PROPOSAL_SENT), CONTACTED, PracticePermissions.CLIENT_WRITE),
                Transition("propose", setOf(NEW, CONTACTED), PROPOSAL_SENT, PracticePermissions.CLIENT_WRITE),
                Transition("win", open, WON, PracticePermissions.CLIENT_WRITE),
                Transition("lose", open, LOST, PracticePermissions.CLIENT_WRITE, listOf(LOST_REASON)),
            ),
        )
}

/** A link between people of client groups, always `active`; removing it deletes it. */
object RelatedPersonKind : RecordKind {
    override val type = "related_person"
    override val table = RecordTables.RELATED_PERSON
    override val initialStatus = "active"
    override val writePermission = PracticePermissions.CLIENT_WRITE

    override val machine = StateMachine<TransitionContext>(type, mapOf("active" to Tone.INFO), emptyList())
}
