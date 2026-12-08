package bg.taxfiller.work.service

import bg.taxfiller.messaging.MemberAbsenceSet
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.work.entity.MemberAbsenceRow
import bg.taxfiller.work.repository.MemberCalendar
import java.util.UUID

/**
 * Keeps the member projections from identity's member events: `member_status` (a deactivated member is refused at
 * once, `member_inactive`, without waiting for their token to run out; joining or rejoining lets them in again),
 * `member_directory` (membership id → account id) and `member_absence` (dates only, for capacity). Repeated events
 * change nothing, so redeliveries are harmless. Identity announces no removed absence yet, so one removed there stays.
 */
class MemberStatusService(
    private val projection: AccessProjection,
    private val calendar: MemberCalendar,
    private val transactions: FirmTransactions,
) {
    fun joined(
        firmId: UUID,
        membershipId: UUID,
        userId: UUID,
    ) = transactions.inFirm(firmId) {
        projection.memberStatusChanged(firmId, userId.toString(), active = true)
        calendar.membershipJoined(firmId, membershipId, userId.toString())
    }

    fun deactivated(
        firmId: UUID,
        userId: UUID,
    ) = transactions.inFirm(firmId) { projection.memberStatusChanged(firmId, userId.toString(), active = false) }

    fun absenceSet(event: MemberAbsenceSet) =
        transactions.inFirm(event.firmId) {
            calendar.absenceSet(
                MemberAbsenceRow(event.firmId, event.absenceId, event.memberId, event.fromDate, event.toDate, event.coverMemberId),
            )
        }
}
