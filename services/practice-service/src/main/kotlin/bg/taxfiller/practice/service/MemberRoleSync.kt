package bg.taxfiller.practice.service

import bg.taxfiller.practice.repository.MemberDirectory
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.FirmRole
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Keeps `member_role` current from the members' own tokens (AF56): identity announces a member's roles only when they
 * join (`identity.member.joined.v1`), not when a partner changes them later, and members who joined before practice kept
 * roles were never announced to it. A request this service answered without an error shows the member's firm roles as
 * identity signed them at the token's last refresh; when they differ from what was last written here, they are written.
 * Only firm roles count (a portal contact's `contact` is none); a delegated token (`act`) is someone else's and is
 * skipped. The last roles written per member are remembered in memory, so a member costs one write per change and
 * process, not one per request. Who is deactivated stays the member events' (`member_status`).
 */
class MemberRoleSync(
    private val directory: MemberDirectory,
    private val transactions: FirmTransactions,
) {
    private val known = ConcurrentHashMap<String, List<String>>()

    fun seen(principal: Principal) {
        if (principal.isDelegated || principal.isClientToken) return
        val firm = FirmClaims.firmOrNull(principal) ?: return
        val roles =
            principal.wsRoles
                .filter { FirmRole.fromKey(it) != null }
                .distinct()
                .sorted()
        if (roles.isEmpty()) return
        val key = "$firm/${principal.subject}"
        if (known[key] == roles) return
        write(firm, principal.subject, roles)
        if (known.size >= MAX_REMEMBERED) known.clear()
        known[key] = roles
    }

    /** Forgets what was written, so the next request of each member writes again (after an event changed the table). */
    fun forget(
        firmId: UUID,
        memberSub: String,
    ) {
        known.remove("$firmId/$memberSub")
    }

    private fun write(
        firm: UUID,
        sub: String,
        roles: List<String>,
    ) = transactions.inFirm(firm) { directory.rolesChanged(firm, sub, roles) }

    private companion object {
        /** Members remembered per process before the memory starts again (a write each on their next request). */
        const val MAX_REMEMBERED = 10_000
    }
}
