package bg.taxfiller.messaging

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Firm tenancy events of identity-service (AX04, contracts/asyncapi/events.yaml): a firm was created, a member joined
 * or was deactivated, an absence was set or removed, a portal contact accepted their invitation. Stream `MEMBERS`, subjects
 * `identity.firm.>` and `identity.member.>`; the
 * firm services keep their member projections (`inactiveMembers`) from them, so they are kept 30 days. Ids, role keys
 * and dates only: never a name, an address or a team name. [actorId] is the person who acted.
 */
object FirmEvents {
    const val STREAM = "MEMBERS"
    const val FIRM_CREATED = "identity.firm.created.v1"
    const val MEMBER_JOINED = "identity.member.joined.v1"
    const val MEMBER_DEACTIVATED = "identity.member.deactivated.v1"
    const val ABSENCE_SET = "identity.member.absence_set.v1"
    const val ABSENCE_REMOVED = "identity.member.absence_removed.v1"

    /** A portal contact, who is no member; under `identity.firm.>` because a deployed stream keeps its subjects. */
    const val CONTACT_JOINED = "identity.firm.contact_joined.v1"
    val RETENTION: Duration = Duration.ofDays(30)

    val streamSpec = StreamSpec(STREAM, listOf("identity.firm.>", "identity.member.>"), RETENTION)
}

/** Payload of `identity.firm.created.v1`: the firm and its first member (the partner who created it). */
data class FirmCreated(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: UUID,
    val memberId: UUID,
    val userId: UUID,
)

/** Payload of `identity.member.joined.v1`: a membership became active (created, accepted invitation, or reactivated). */
data class MemberJoined(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: UUID,
    val memberId: UUID,
    val userId: UUID,
    val roles: List<String>,
)

/** Payload of `identity.member.deactivated.v1`: [handoverTo] is the membership that takes over the work, if any. */
data class MemberDeactivated(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: UUID,
    val memberId: UUID,
    val userId: UUID,
    val handoverTo: UUID?,
)

/**
 * Payload of `identity.member.absence_set.v1`: dates and the covering membership, never a reason. [userId] and
 * [coverUserId] are the two members' account ids (AF05, additive), so a consumer that missed their `joined` events can
 * still tell whose records the absence is about; null in events from before.
 */
data class MemberAbsenceSet(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: UUID,
    val memberId: UUID,
    val absenceId: UUID,
    val fromDate: LocalDate,
    val toDate: LocalDate,
    val coverMemberId: UUID?,
    val userId: UUID? = null,
    val coverUserId: UUID? = null,
)

/** Payload of `identity.member.absence_removed.v1` (AF05): the absence of [memberId] no longer holds. */
data class MemberAbsenceRemoved(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: UUID,
    val memberId: UUID,
    val absenceId: UUID,
)

/**
 * Payload of `identity.firm.contact_joined.v1`: the account [userId] accepted the invitation [invitationId] to the
 * portal access [portalAccessId] with an address that matched. It gives no access by itself: practice-service activates
 * the access when the invitation is the one it asked for last.
 */
data class ContactJoined(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: UUID,
    val portalAccessId: UUID,
    val invitationId: UUID,
    val userId: UUID,
)
