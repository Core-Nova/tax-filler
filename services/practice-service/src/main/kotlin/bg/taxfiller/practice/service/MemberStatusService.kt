package bg.taxfiller.practice.service

import bg.taxfiller.practice.repository.MemberDirectory
import bg.taxfiller.records.AccessProjection
import java.time.Instant
import java.util.UUID

/** Where a member's roles go: the directory, and the token learning that must write them again after an event. */
data class MemberRoles(
    val directory: MemberDirectory,
    val sync: MemberRoleSync,
)

/**
 * Keeps the `member_status` projection from identity's member events: a deactivated member is refused at once
 * (`member_inactive`), without waiting for their token to run out; joining (or rejoining) lets them in again.
 * Repeated events change nothing, so redeliveries are harmless. AF56: the roles a member joined with are kept too
 * (`member_role`), so a public-page sign-up that names nobody reaches the members with `firm.manage`; later changes
 * from `identity.member.changed.v1`, and from the members' tokens ([MemberRoleSync]) where an event was missed. Each
 * event's `occurredAt` is kept, so a token issued before it cannot write roles back.
 */
class MemberStatusService(
    private val projection: AccessProjection,
    private val transactions: FirmTransactions,
    private val roles: MemberRoles,
) {
    fun joined(
        firmId: UUID,
        userId: UUID,
        roles: List<String>,
        at: Instant,
    ) = transactions.inFirm(firmId) {
        projection.memberStatusChanged(firmId, userId.toString(), active = true, at)
        this.roles.directory.rolesChanged(firmId, userId.toString(), roles, at)
        this.roles.sync.forget(firmId, userId.toString())
    }

    /** identity's `identity.member.changed.v1`: the roles after a partner's change; the status is left alone. */
    fun rolesChanged(
        firmId: UUID,
        userId: UUID,
        roles: List<String>,
        at: Instant,
    ) = transactions.inFirm(firmId) {
        this.roles.directory.rolesChanged(firmId, userId.toString(), roles, at)
        this.roles.sync.forget(firmId, userId.toString())
    }

    fun deactivated(
        firmId: UUID,
        userId: UUID,
        at: Instant,
    ) = transactions.inFirm(firmId) {
        projection.memberStatusChanged(firmId, userId.toString(), active = false, at)
        this.roles.directory.announced(firmId, userId.toString(), at)
        this.roles.sync.forget(firmId, userId.toString())
    }
}
