package bg.taxfiller.compliance.service

import bg.taxfiller.records.AccessProjection
import java.time.Instant
import java.util.UUID

/**
 * Keeps the `member_status` projection from identity's member events: a deactivated member is refused at once
 * (`member_inactive`), without waiting for their token to run out; joining (or rejoining) lets them in again.
 * Repeated and late events change nothing, so redeliveries are harmless.
 */
class MemberStatusService(
    private val projection: AccessProjection,
    private val transactions: FirmTransactions,
) {
    fun joined(
        firmId: UUID,
        userId: UUID,
        at: Instant,
    ) = transactions.inFirm(firmId) { projection.memberStatusChanged(firmId, userId.toString(), active = true, at) }

    fun deactivated(
        firmId: UUID,
        userId: UUID,
        at: Instant,
    ) = transactions.inFirm(firmId) { projection.memberStatusChanged(firmId, userId.toString(), active = false, at) }
}
