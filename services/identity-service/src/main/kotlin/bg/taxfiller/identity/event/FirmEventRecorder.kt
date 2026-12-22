package bg.taxfiller.identity.event

import bg.taxfiller.identity.model.Absence
import bg.taxfiller.identity.model.ContactInvitation
import bg.taxfiller.identity.model.Membership
import bg.taxfiller.messaging.ContactJoined
import bg.taxfiller.messaging.FirmCreated
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberAbsenceRemoved
import bg.taxfiller.messaging.MemberAbsenceSet
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * Records the firm events (`identity.firm.created.v1`, `identity.member.*`, AX04) in the caller's transaction through
 * identity's outbox. Ids, role keys and dates only: never a name, an address or a team. [actor] is the person who acted.
 */
interface FirmEventRecorder {
    fun firmCreated(
        partner: Membership,
        actor: UUID,
    )

    fun memberJoined(
        member: Membership,
        actor: UUID,
    )

    fun memberDeactivated(
        member: Membership,
        actor: UUID,
    )

    /** The member's firm roles changed ([member] after the change): `identity.member.changed.v1`. */
    fun memberChanged(
        member: Membership,
        actor: UUID,
    )

    /** [userId] and [coverUserId] are the accounts of the absent and the covering membership. */
    fun absenceSet(
        absence: Absence,
        userId: UUID,
        coverUserId: UUID?,
        actor: UUID,
    )

    fun absenceRemoved(
        absence: Absence,
        actor: UUID,
    )

    /** [userId] accepted a portal invitation; practice-service activates the access it names. */
    fun contactJoined(
        invitation: ContactInvitation,
        userId: UUID,
    )
}

class OutboxFirmEventRecorder(
    private val outbox: OutboxStore,
    private val json: ObjectMapper,
    private val clock: Clock,
) : FirmEventRecorder {
    override fun firmCreated(
        partner: Membership,
        actor: UUID,
    ) {
        val id = UUID.randomUUID()
        add(id, FirmEvents.FIRM_CREATED, FirmCreated(id, clock.instant(), partner.firmId, actor, partner.id, partner.userId))
    }

    override fun memberJoined(
        member: Membership,
        actor: UUID,
    ) {
        val id = UUID.randomUUID()
        val payload = MemberJoined(id, clock.instant(), member.firmId, actor, member.id, member.userId, member.roles.sorted())
        add(id, FirmEvents.MEMBER_JOINED, payload)
    }

    override fun memberDeactivated(
        member: Membership,
        actor: UUID,
    ) {
        val id = UUID.randomUUID()
        val payload = MemberDeactivated(id, clock.instant(), member.firmId, actor, member.id, member.userId, member.handoverTo)
        add(id, FirmEvents.MEMBER_DEACTIVATED, payload)
    }

    override fun memberChanged(
        member: Membership,
        actor: UUID,
    ) {
        val id = UUID.randomUUID()
        val payload = MemberChanged(id, clock.instant(), member.firmId, actor, member.id, member.userId, member.roles.sorted())
        add(id, MEMBER_CHANGED, payload)
    }

    override fun absenceSet(
        absence: Absence,
        userId: UUID,
        coverUserId: UUID?,
        actor: UUID,
    ) {
        val id = UUID.randomUUID()
        val payload =
            MemberAbsenceSet(
                eventId = id,
                occurredAt = clock.instant(),
                firmId = absence.firmId,
                actorId = actor,
                memberId = absence.membershipId,
                absenceId = absence.id,
                fromDate = absence.startsOn,
                toDate = absence.endsOn,
                coverMemberId = absence.coverMembershipId,
                userId = userId,
                coverUserId = coverUserId,
            )
        add(id, FirmEvents.ABSENCE_SET, payload)
    }

    override fun absenceRemoved(
        absence: Absence,
        actor: UUID,
    ) {
        val id = UUID.randomUUID()
        val payload = MemberAbsenceRemoved(id, clock.instant(), absence.firmId, actor, absence.membershipId, absence.id)
        add(id, FirmEvents.ABSENCE_REMOVED, payload)
    }

    override fun contactJoined(
        invitation: ContactInvitation,
        userId: UUID,
    ) {
        val id = UUID.randomUUID()
        val payload =
            ContactJoined(id, clock.instant(), invitation.firmId, userId, invitation.portalAccessId, invitation.id, userId)
        add(id, FirmEvents.CONTACT_JOINED, payload)
    }

    private fun add(
        id: UUID,
        subject: String,
        payload: Any,
    ) = outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())

    companion object {
        /** Under `identity.member.>`, so on stream `MEMBERS` with the other member events. */
        const val MEMBER_CHANGED = "identity.member.changed.v1"
    }
}

/** Payload of `identity.member.changed.v1`: ids and the firm role keys after the change, nothing else. */
data class MemberChanged(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: UUID,
    val memberId: UUID,
    val userId: UUID,
    val roles: List<String>,
)
