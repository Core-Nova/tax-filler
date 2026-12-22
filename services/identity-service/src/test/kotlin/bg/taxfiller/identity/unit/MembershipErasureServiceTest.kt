package bg.taxfiller.identity.unit

import bg.taxfiller.identity.event.FirmEventRecorder
import bg.taxfiller.identity.model.Absence
import bg.taxfiller.identity.model.ContactInvitation
import bg.taxfiller.identity.model.MemberStatus
import bg.taxfiller.identity.model.Membership
import bg.taxfiller.identity.repository.AbsenceRepository
import bg.taxfiller.identity.repository.FirmInvitationRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.service.MemberService
import bg.taxfiller.identity.service.MembershipErasureService
import bg.taxfiller.web.ConflictException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** AX04: what account deletion does to the person's firms; repositories and [MemberService] are mocks, every id is random. */
class MembershipErasureServiceTest {
    private val now = Instant.parse("2027-03-01T09:00:00Z")
    private val memberships = mock(MembershipRepository::class.java)
    private val members = mock(MemberService::class.java)
    private val absences = mock(AbsenceRepository::class.java)
    private val invitations = mock(FirmInvitationRepository::class.java)
    private val events = RecordingEvents()
    private val service =
        MembershipErasureService(memberships, members, absences, invitations, events, Clock.fixed(now, ZoneOffset.UTC))

    private val user = UUID.randomUUID()
    private val firm = UUID.randomUUID()
    private val hash = "a".repeat(64)

    private fun membership(
        vararg roles: String,
        userId: UUID = user,
        status: MemberStatus = MemberStatus.ACTIVE,
    ) = Membership.joining(firm, userId, roles.toSet(), now).copy(status = status)

    private fun absence(
        of: UUID,
        cover: UUID?,
    ) = Absence(UUID.randomUUID(), firm, of, LocalDate.of(2027, 3, 8), LocalDate.of(2027, 3, 12), cover, 1, UUID.randomUUID(), now)

    @Test
    fun `the last partner of a firm with other active members is refused`() {
        `when`(memberships.listByUser(user)).thenReturn(listOf(membership("partner")))
        `when`(memberships.lockActivePartners(firm)).thenReturn(1)
        `when`(memberships.countActive(firm)).thenReturn(2)
        shouldThrow<ConflictException> { service.requireNoFirmLeftWithoutPartner(user) }.code shouldBe "last_partner"
    }

    @Test
    fun `the sole member of a firm, a partner among others and a non-partner may leave`() {
        `when`(memberships.listByUser(user)).thenReturn(listOf(membership("partner")))
        `when`(memberships.lockActivePartners(firm)).thenReturn(1)
        `when`(memberships.countActive(firm)).thenReturn(1)
        service.requireNoFirmLeftWithoutPartner(user)

        `when`(memberships.lockActivePartners(firm)).thenReturn(2)
        `when`(memberships.countActive(firm)).thenReturn(3)
        service.requireNoFirmLeftWithoutPartner(user)

        val other = UUID.randomUUID()
        `when`(memberships.listByUser(other)).thenReturn(listOf(membership("accountant", userId = other)))
        service.requireNoFirmLeftWithoutPartner(other)
    }

    @Test
    fun `an inactive partner membership does not block`() {
        `when`(memberships.listByUser(user)).thenReturn(listOf(membership("partner", status = MemberStatus.INACTIVE)))
        service.requireNoFirmLeftWithoutPartner(user)
        verify(memberships, never()).lockActivePartners(firm)
    }

    @Test
    fun `active memberships end through the member path, own absences go and covered ones are set again without cover`() {
        val own = membership("accountant")
        val former = membership("assistant", status = MemberStatus.INACTIVE).copy(firmId = UUID.randomUUID())
        val colleague = membership("partner", userId = UUID.randomUUID())
        val away = absence(own.id, null)
        val covered = absence(colleague.id, own.id)
        `when`(memberships.listByUser(user)).thenReturn(listOf(own, former))
        `when`(members.endForDeletedAccount(own)).thenReturn(own.copy(status = MemberStatus.INACTIVE))
        `when`(absences.listInvolving(own.id)).thenReturn(listOf(away, covered))
        `when`(absences.listInvolving(former.id)).thenReturn(emptyList())
        `when`(absences.delete(away.id)).thenReturn(true)
        `when`(absences.delete(covered.id)).thenReturn(true)
        `when`(memberships.findById(colleague.id)).thenReturn(colleague)
        `when`(invitations.cancelOpenTo(hash)).thenReturn(1)

        service.leaveAll(user, hash)

        verify(members).endForDeletedAccount(own)
        verify(members, never()).endForDeletedAccount(former)
        events.removed shouldContainExactly listOf(away.id to user, covered.id to user)
        val again = events.set.single()
        again.absence.membershipId shouldBe colleague.id
        again.absence.coverMembershipId shouldBe null
        (again.absence.startsOn to again.absence.endsOn) shouldBe (covered.startsOn to covered.endsOn)
        again.absence.createdAt shouldBe now
        (again.absence.id == covered.id) shouldBe false
        again.userId shouldBe colleague.userId
        again.coverUserId shouldBe null
        again.actor shouldBe user
        verify(invitations).cancelOpenTo(hash)
    }

    @Test
    fun `a repeat finds nothing left to end and announces nothing`() {
        val ended = membership("accountant", status = MemberStatus.INACTIVE)
        val gone = absence(ended.id, null)
        `when`(memberships.listByUser(user)).thenReturn(listOf(ended))
        `when`(absences.listInvolving(ended.id)).thenReturn(listOf(gone))
        `when`(absences.delete(gone.id)).thenReturn(false)

        service.leaveAll(user, hash)

        verify(members, never()).endForDeletedAccount(ended)
        events.removed.shouldBeEmpty()
        events.set.shouldBeEmpty()
    }

    private data class SetCall(
        val absence: Absence,
        val userId: UUID,
        val coverUserId: UUID?,
        val actor: UUID,
    )

    /** Records the absence events; the membership events are [MemberService]'s, a mock here. */
    private class RecordingEvents : FirmEventRecorder {
        val removed = mutableListOf<Pair<UUID, UUID>>()
        val set = mutableListOf<SetCall>()

        override fun firmCreated(
            partner: Membership,
            actor: UUID,
        ) = Unit

        override fun memberJoined(
            member: Membership,
            actor: UUID,
        ) = Unit

        override fun memberDeactivated(
            member: Membership,
            actor: UUID,
        ) = Unit

        override fun memberChanged(
            member: Membership,
            actor: UUID,
        ) = Unit

        override fun absenceSet(
            absence: Absence,
            userId: UUID,
            coverUserId: UUID?,
            actor: UUID,
        ) {
            set += SetCall(absence, userId, coverUserId, actor)
        }

        override fun absenceRemoved(
            absence: Absence,
            actor: UUID,
        ) {
            removed += absence.id to actor
        }

        override fun contactJoined(
            invitation: ContactInvitation,
            userId: UUID,
        ) = Unit
    }
}
