package bg.taxfiller.practice.model

import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import java.util.UUID

/**
 * Power of attorney (demo `LIFE.poa`): prepared (`draft`), with the client to sign (`signing`), signed, registered with
 * the authority (`active`), renewal with the client (`renewing`), revoked. Signing and registering take their date as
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

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(
                DRAFT to Tone.NEUTRAL,
                SIGNING to Tone.WARNING,
                SIGNED to Tone.INFO,
                ACTIVE to Tone.SUCCESS,
                RENEWING to Tone.WARNING,
                REVOKED to Tone.NEUTRAL,
            ),
            listOf(
                Transition("send", setOf(DRAFT), SIGNING, PracticePermissions.POA_WRITE),
                Transition("sign", setOf(SIGNING), SIGNED, PracticePermissions.POA_WRITE, listOf(SIGNED_ON)),
                Transition("register", setOf(SIGNED), ACTIVE, PracticePermissions.POA_WRITE, listOf(REGISTERED_ON)),
                Transition("renew", setOf(ACTIVE), RENEWING, PracticePermissions.POA_WRITE),
                Transition("renewed", setOf(RENEWING), ACTIVE, PracticePermissions.POA_WRITE, listOf(SIGNED_ON, EXPIRES_ON)),
                Transition("revoke", setOf(ACTIVE), REVOKED, PracticePermissions.POA_WRITE),
                Transition("prepare", setOf(REVOKED), DRAFT, PracticePermissions.POA_WRITE),
            ),
        )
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

    /** The command that sends the invitation mail. */
    const val INVITE = "invite"

    override val type = "portal_access"
    override val table = RecordTables.PORTAL_ACCESS
    override val initialStatus = INVITED
    override val writePermission = PracticePermissions.CLIENT_WRITE
    override val readOnlyFields = setOf(ACCOUNT_ID, INVITATION_ID, INVITED_AT)

    override val machine =
        StateMachine<TransitionContext>(
            type,
            mapOf(INVITED to Tone.INFO, ACTIVE to Tone.SUCCESS, REMOVED to Tone.NEUTRAL),
            listOf(
                Transition("remove", setOf(INVITED, ACTIVE), REMOVED, PracticePermissions.CLIENT_WRITE),
                Transition("reinvite", setOf(REMOVED), INVITED, PracticePermissions.CLIENT_WRITE),
            ),
        )
}
