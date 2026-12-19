package bg.taxfiller.identity.model

import bg.taxfiller.messaging.ErasureEvents
import bg.taxfiller.records.RecordLifecycle
import bg.taxfiller.records.RecordStatus
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import bg.taxfiller.security.authz.Permission
import java.time.Instant

/**
 * Who makes a move on a firm record: a member ([caller]) through the API, or the service itself (null), on an accepted
 * invitation, a deleted account or the clock. Moves marked `automatic` are the service's only.
 */
data class FirmMover(
    val caller: FirmCaller?,
) {
    val isSystem: Boolean get() = caller == null

    companion object {
        val SYSTEM = FirmMover(null)
    }
}

/**
 * A record kind identity-service owns (AF52): members, invites and absences. [machine] holds the member moves the API
 * offers and enforces; [otherMoves] the moves the service makes itself, which its logic asks before writing.
 * `GET /v1/record-kinds` serves both through [lifecycle], never a copy.
 */
interface FirmRecordKind {
    val type: String
    val initialStatus: String
    val machine: StateMachine<FirmMover>
    val otherMoves: List<StateMachine<FirmMover>> get() = emptyList()

    fun lifecycle(): RecordLifecycle = machine.lifecycle(initialStatus, otherMoves)

    fun status(key: String): RecordStatus = machine.status(key)

    companion object {
        /** Every kind, in the order the record kinds endpoint serves them. */
        val ALL: List<FirmRecordKind> get() = listOf(MemberKind, InviteKind, AbsenceKind)
    }
}

/** The machines' question whether a move comes from the service itself (top level: the kinds initialise apart). */
private val systemMover: (FirmMover) -> Boolean = { it.isSystem }

/**
 * A membership: `active` from joining; the partner deactivates (with an optional handover) and reactivates. The service
 * itself ends it when the person deletes their account and makes it active again when a former member accepts a new
 * invitation.
 */
object MemberKind : FirmRecordKind {
    const val ACTIVE = "active"
    const val INACTIVE = "inactive"
    const val HANDOVER_TO = "handoverTo"
    const val INVITATION_ACCEPTED = "invitation.accepted"

    override val type = "member"
    override val initialStatus = ACTIVE

    private val tones = mapOf(ACTIVE to Tone.SUCCESS, INACTIVE to Tone.NEUTRAL)
    private val manage = Permission.FIRM_MEMBERS_MANAGE.key

    override val machine =
        StateMachine(
            type,
            tones,
            listOf(
                Transition("deactivate", setOf(ACTIVE), INACTIVE, manage, listOf(HANDOVER_TO)),
                Transition("reactivate", setOf(INACTIVE), ACTIVE, manage),
            ),
            systemMover,
        )

    /** The service's own moves: a former member rejoins with an invitation; a deleted account ends the membership. */
    val automatic =
        StateMachine(
            type,
            tones,
            listOf(
                Transition("rejoin", setOf(INACTIVE), ACTIVE, Permission.FIRM_JOIN.key, automatic = INVITATION_ACCEPTED),
                Transition("end", setOf(ACTIVE), INACTIVE, Permission.ACCOUNT_DELETE.key, automatic = ErasureEvents.USER_DELETED),
            ),
            systemMover,
        )

    override val otherMoves get() = listOf(automatic)

    fun statusOf(member: Membership): String = if (member.isActive) ACTIVE else INACTIVE
}

/**
 * An invitation to join a firm: `open` until the invited person accepts it with the code, the partner cancels it or its
 * time passes (`expired`, read from `expiresAt`: nothing is written). A deleted account cancels the invitations sent to
 * its address that are still open in the table, expired or not.
 */
object InviteKind : FirmRecordKind {
    const val OPEN = "open"
    const val EXPIRED = "expired"
    const val ACCEPTED = "accepted"
    const val CANCELLED = "cancelled"
    const val CANCEL = "cancel"
    const val CODE_ACCEPTED = "invitation.accepted"
    const val CLOCK = "invitation.expires_at"

    override val type = "invite"
    override val initialStatus = OPEN

    private val tones = mapOf(OPEN to Tone.INFO, EXPIRED to Tone.WARNING, ACCEPTED to Tone.SUCCESS, CANCELLED to Tone.NEUTRAL)

    override val machine =
        StateMachine(
            type,
            tones,
            listOf(Transition(CANCEL, setOf(OPEN), CANCELLED, Permission.FIRM_MEMBERS_MANAGE.key)),
            systemMover,
        )

    /** The service's own moves: the code accepted, the time passed, the invited account deleted. */
    val automatic =
        StateMachine(
            type,
            tones,
            listOf(
                Transition("accept", setOf(OPEN), ACCEPTED, Permission.FIRM_JOIN.key, automatic = CODE_ACCEPTED),
                Transition("expire", setOf(OPEN), EXPIRED, Permission.FIRM_MEMBERS_MANAGE.key, automatic = CLOCK),
                Transition(
                    "withdraw",
                    setOf(OPEN, EXPIRED),
                    CANCELLED,
                    Permission.ACCOUNT_DELETE.key,
                    automatic = ErasureEvents.USER_DELETED,
                ),
            ),
            systemMover,
        )

    override val otherMoves get() = listOf(automatic)

    /** The status the firm sees at [now]: an invitation still open in the table whose time has passed is `expired`. */
    fun statusOf(
        invitation: FirmInvitation,
        now: Instant,
    ): String =
        when {
            invitation.isOpen(now) -> OPEN
            invitation.status == InvitationStatus.OPEN -> EXPIRED
            invitation.status == InvitationStatus.ACCEPTED -> ACCEPTED
            else -> CANCELLED
        }
}

/** An absence: `set` from the day it is made until it is removed (a delete, not a move); a change is a new absence. */
object AbsenceKind : FirmRecordKind {
    const val SET = "set"

    override val type = "absence"
    override val initialStatus = SET
    override val machine = StateMachine(type, mapOf(SET to Tone.INFO), emptyList(), systemMover)
}
