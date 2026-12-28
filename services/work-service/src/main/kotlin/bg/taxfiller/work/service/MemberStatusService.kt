package bg.taxfiller.work.service

import bg.taxfiller.messaging.MemberAbsenceRemoved
import bg.taxfiller.messaging.MemberAbsenceSet
import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.AnnouncedAbsence
import java.time.Instant
import java.util.UUID

/**
 * Keeps the member projections from identity's member events: `member_status` (a deactivated member is refused at
 * once, `member_inactive`, without waiting for their token to run out; joining or rejoining lets them in again),
 * `member_directory` (membership id → account id) and `member_absence` (dates and cover only, for capacity and for who
 * takes the tasks of a member who is away). Repeated and late events change nothing, so redeliveries are harmless.
 */
class MemberStatusService(
    private val projection: AccessProjection,
    private val absences: AbsenceProjection,
    private val transactions: FirmTransactions,
) {
    fun joined(
        firmId: UUID,
        membershipId: UUID,
        userId: UUID,
        at: Instant,
    ) = transactions.inFirm(firmId) {
        projection.memberStatusChanged(firmId, userId.toString(), active = true, at)
        absences.membershipKnown(firmId, membershipId, userId.toString())
    }

    fun deactivated(
        firmId: UUID,
        userId: UUID,
        at: Instant,
    ) = transactions.inFirm(firmId) { projection.memberStatusChanged(firmId, userId.toString(), active = false, at) }

    fun absenceSet(event: MemberAbsenceSet) =
        transactions.inFirm(event.firmId) {
            event.userId?.let { absences.membershipKnown(event.firmId, event.memberId, it.toString()) }
            absences.absenceSet(
                event.firmId,
                AnnouncedAbsence(event.absenceId, event.memberId, event.fromDate, event.toDate, event.coverMemberId),
            )
            val cover = event.coverMemberId
            val coverAccount = event.coverUserId
            if (cover != null && coverAccount != null) absences.membershipKnown(event.firmId, cover, coverAccount.toString())
        }

    fun absenceRemoved(event: MemberAbsenceRemoved) =
        transactions.inFirm(event.firmId) { absences.absenceRemoved(event.firmId, event.absenceId, event.memberId) }
}
