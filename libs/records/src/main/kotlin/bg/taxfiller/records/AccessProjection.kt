package bg.taxfiller.records

import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.authz.FirmContext
import bg.taxfiller.web.authz.FirmFacts
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Instant
import java.util.UUID

/** One portal access as practice-service announces it (`practice.portal.access_changed.v1`). */
data class PortalGrant(
    val accessId: UUID,
    val clientId: UUID,
    val accountSub: String?,
    val rights: Set<String>,
    val entityIds: Set<UUID>,
    val active: Boolean,
)

/**
 * The portal permissions a portal access gives: every active access lets the contact read and write to the firm
 * (`portal.read`, `portal.message`); each right (`sign`, `pay`, `upload`, `approve`) adds `portal.<right>`.
 */
object PortalRights {
    /** The rights a portal access may name. */
    val RIGHTS = setOf("sign", "pay", "upload", "approve")

    /** The `ws_roles` value of a client's portal contact. */
    const val CONTACT_ROLE = "contact"

    private val BASE = setOf(Permission.PORTAL_READ, Permission.PORTAL_MESSAGE)

    fun permissions(rights: Collection<String>): Set<Permission> =
        BASE + rights.filter { it in RIGHTS }.mapNotNull { Permission.fromKey("portal.$it") }
}

/**
 * Each firm service's small copy of who may see what (`client_access` and `member_status`, [RecordsSchema]), kept
 * from practice-service's `client.access_changed` and identity's `member.deactivated` / `member.joined` events. It
 * answers the decision function's firm facts, so a deactivated member or an unassigned person is refused at once,
 * without waiting for their token to run out. With [portal] (the service has [RecordsSchema.PORTAL_TABLES]) it also
 * answers a portal contact's rights on the record's client, from `practice.portal.access_changed.v1`.
 *
 * Every write takes the time of the event it comes from and changes nothing (false) when a newer event about the same
 * member, client or access was applied ([ProjectionClock]). The service that owns the record passes null: its own
 * transactions are the order.
 */
class AccessProjection(
    private val jdbc: JdbcClient,
    private val portal: Boolean = false,
) : FirmFacts {
    private val clock = ProjectionClock(jdbc)

    /** practice-service changed who may see [clientId]: [members] are the subs assigned when it is [restricted]. */
    fun clientAccessChanged(
        firmId: UUID,
        clientId: UUID,
        restricted: Boolean,
        members: Set<String>,
        at: Instant?,
    ): Boolean {
        if (isLate(firmId, CLIENT_ACCESS, clientId.toString(), at)) return false
        jdbc
            .sql(
                """
                insert into client_access (firm_id, client_id, restricted, members) values (?, ?, ?, ?)
                on conflict (firm_id, client_id) do update set restricted = excluded.restricted, members = excluded.members
                """.trimIndent(),
            ).params(firmId, clientId, restricted, members.sorted().toTypedArray())
            .update()
        return true
    }

    /** identity: [memberSub] joined ([active] true) or was deactivated (false) in [firmId]. */
    fun memberStatusChanged(
        firmId: UUID,
        memberSub: String,
        active: Boolean,
        at: Instant?,
    ): Boolean {
        if (isLate(firmId, MEMBER_STATUS, memberSub, at)) return false
        jdbc
            .sql(
                """
                insert into member_status (firm_id, member_sub, active) values (?, ?, ?)
                on conflict (firm_id, member_sub) do update set active = excluded.active
                """.trimIndent(),
            ).params(firmId, memberSub, active)
            .update()
        return true
    }

    /**
     * practice-service changed a portal access: an active one with an account is kept (replacing what it said before),
     * anything else (invited, removed, deleted) gives no access any more.
     */
    fun portalAccessChanged(
        firmId: UUID,
        grant: PortalGrant,
        at: Instant?,
    ): Boolean {
        check(portal) { "this projection keeps no portal access (AccessProjection(jdbc, portal = true))" }
        if (isLate(firmId, PORTAL_ACCESS, grant.accessId.toString(), at)) return false
        val sub = grant.accountSub
        if (!grant.active || sub.isNullOrBlank()) {
            jdbc.sql("delete from portal_access where firm_id = ? and access_id = ?").params(firmId, grant.accessId).update()
            return true
        }
        jdbc
            .sql(
                """
                insert into portal_access (firm_id, access_id, account_sub, client_id, rights, entity_ids) values (?, ?, ?, ?, ?, ?)
                on conflict (firm_id, access_id) do update set account_sub = excluded.account_sub, client_id = excluded.client_id,
                    rights = excluded.rights, entity_ids = excluded.entity_ids
                """.trimIndent(),
            ).params(
                firmId,
                grant.accessId,
                sub,
                grant.clientId,
                grant.rights.sorted().toTypedArray(),
                grant.entityIds
                    .map { it.toString() }
                    .sorted()
                    .toTypedArray(),
            ).update()
        return true
    }

    private fun isLate(
        firmId: UUID,
        kind: String,
        key: String,
        at: Instant?,
    ): Boolean = at != null && !clock.advance(firmId, kind, key, at)

    /** The facts for one decision: is this caller deactivated here, who may see the record's client, a contact's rights. */
    override fun of(
        subject: Subject,
        resource: Resource,
    ): FirmContext {
        val firm = resource.firm?.let { runCatching { UUID.fromString(it) }.getOrNull() } ?: return FirmContext()
        val person = subject as? Subject.Person ?: return FirmContext()
        val sub = person.sub
        val inactive = if (isInactive(firm, sub)) setOf(sub) else emptySet()
        val restricted = resource.client?.let { restrictedMembers(firm, it) }.orEmpty()
        val contact = portal && PortalRights.CONTACT_ROLE in person.wsRoles
        val portalAccess =
            resource.client
                ?.takeIf { contact }
                ?.let { portalRights(firm, sub, it) }
                .orEmpty()
        return FirmContext(inactiveMembers = inactive, restrictedClients = restricted, portalAccess = portalAccess)
    }

    /**
     * Whether work on a record of [clientId] (null: of no client) may be given to [memberSub]: not deactivated here, and
     * assigned to the client when it is restricted. The firm is bound by the caller.
     */
    fun mayTake(
        firmId: UUID,
        memberSub: String,
        clientId: UUID?,
    ): Boolean {
        if (isInactive(firmId, memberSub)) return false
        val members = clientId?.let { restrictedMembers(firmId, it.toString())[it.toString()] }
        return members == null || memberSub in members
    }

    /**
     * Whether [memberSub] is known here as an active member of [firmId]: identity announced them joined
     * (`identity.member.joined.v1`) and not deactivated since. Unknown reads as no (fail closed), unlike the decision
     * facts above, where only a known deactivation refuses (the token already proves membership there). AF04: who may be
     * named lead, backup or team of a client group.
     */
    fun isActiveMember(
        firmId: UUID,
        memberSub: String,
    ): Boolean =
        jdbc
            .sql("select active from member_status where firm_id = ? and member_sub = ?")
            .params(firmId, memberSub)
            .query(Boolean::class.java)
            .optional()
            .orElse(false)

    private fun isInactive(
        firmId: UUID,
        sub: String,
    ): Boolean =
        jdbc
            .sql("select active from member_status where firm_id = ? and member_sub = ?")
            .params(firmId, sub)
            .query(Boolean::class.java)
            .optional()
            .map { !it }
            .orElse(false)

    private fun restrictedMembers(
        firmId: UUID,
        client: String,
    ): Map<String, Set<String>> {
        val clientId = runCatching { UUID.fromString(client) }.getOrNull() ?: return emptyMap()
        val members =
            jdbc
                .sql("select members from client_access where firm_id = ? and client_id = ? and restricted")
                .params(firmId, clientId)
                .query { rs, _ -> (rs.getArray(1).array as Array<*>).filterIsInstance<String>().toSet() }
                .optional()
                .orElse(null) ?: return emptyMap()
        return mapOf(client to members)
    }

    /** The contact's permissions on [client] from all their active portal accesses to it, or nothing without one. */
    private fun portalRights(
        firmId: UUID,
        sub: String,
        client: String,
    ): Map<String, Map<String, Set<Permission>>> {
        val clientId = runCatching { UUID.fromString(client) }.getOrNull() ?: return emptyMap()
        val grants =
            jdbc
                .sql("select rights from portal_access where firm_id = ? and account_sub = ? and client_id = ?")
                .params(firmId, sub, clientId)
                .query { rs, _ -> (rs.getArray(1).array as Array<*>).filterIsInstance<String>() }
                .list()
        if (grants.isEmpty()) return emptyMap()
        return mapOf(sub to mapOf(client to PortalRights.permissions(grants.flatten())))
    }

    private companion object {
        const val CLIENT_ACCESS = "client_access"
        const val MEMBER_STATUS = "member_status"
        const val PORTAL_ACCESS = "portal_access"
    }
}
