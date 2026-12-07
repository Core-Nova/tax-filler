package bg.taxfiller.records

import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.authz.FirmContext
import bg.taxfiller.web.authz.FirmFacts
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/**
 * Each firm service's small copy of who may see what (`client_access` and `member_status`, [RecordsSchema]), kept
 * from practice-service's `client.access_changed` and identity's `member.deactivated` / `member.joined` events. It
 * answers the decision function's firm facts, so a deactivated member or an unassigned person is refused at once,
 * without waiting for their token to run out.
 */
class AccessProjection(
    private val jdbc: JdbcClient,
) : FirmFacts {
    /** practice-service changed who may see [clientId]: [members] are the subs assigned when it is [restricted]. */
    fun clientAccessChanged(
        firmId: UUID,
        clientId: UUID,
        restricted: Boolean,
        members: Set<String>,
    ) {
        jdbc
            .sql(
                """
                insert into client_access (firm_id, client_id, restricted, members) values (?, ?, ?, ?)
                on conflict (firm_id, client_id) do update set restricted = excluded.restricted, members = excluded.members
                """.trimIndent(),
            ).params(firmId, clientId, restricted, members.sorted().toTypedArray())
            .update()
    }

    /** identity: [memberSub] joined ([active] true) or was deactivated (false) in [firmId]. */
    fun memberStatusChanged(
        firmId: UUID,
        memberSub: String,
        active: Boolean,
    ) {
        jdbc
            .sql(
                """
                insert into member_status (firm_id, member_sub, active) values (?, ?, ?)
                on conflict (firm_id, member_sub) do update set active = excluded.active
                """.trimIndent(),
            ).params(firmId, memberSub, active)
            .update()
    }

    /** The facts for one decision: is this caller deactivated here, and who may see the record's client. */
    override fun of(
        subject: Subject,
        resource: Resource,
    ): FirmContext {
        val firm = resource.firm?.let { runCatching { UUID.fromString(it) }.getOrNull() } ?: return FirmContext()
        val sub = (subject as? Subject.Person)?.sub ?: return FirmContext()
        val inactive = if (isInactive(firm, sub)) setOf(sub) else emptySet()
        val restricted = resource.client?.let { restrictedMembers(firm, it) }.orEmpty()
        return FirmContext(inactiveMembers = inactive, restrictedClients = restricted)
    }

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
}
