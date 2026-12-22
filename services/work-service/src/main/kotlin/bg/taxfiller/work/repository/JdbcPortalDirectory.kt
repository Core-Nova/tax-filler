package bg.taxfiller.work.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** A client group a portal contact holds a right on; [entityIds] empty means every entity of the group. */
data class PortalGrant(
    val clientId: UUID,
    val entityIds: List<String>,
)

/**
 * The portal contacts this service knows from `portal_access` (practice's `practice.portal.access_changed.v1`): who
 * may act for a client group, and for which of its entities (an empty list means all of them).
 */
interface PortalDirectory {
    /** Whether [accountSub] has [right] on client group [clientId] for [entityId] (any entity when null). */
    fun holds(
        firmId: UUID,
        accountSub: String,
        clientId: UUID,
        right: String,
        entityId: UUID?,
    ): Boolean

    /** The client groups [accountSub] holds [right] on, with the entities each access names (empty = all), sorted. */
    fun grants(
        firmId: UUID,
        accountSub: String,
        right: String,
    ): List<PortalGrant>

    /** Whether [accountSub] has any portal access to client group [clientId] (every access reads, `portal.read`). */
    fun hasAccess(
        firmId: UUID,
        accountSub: String,
        clientId: UUID,
    ): Boolean

    /** The account ids of the client group's portal contacts that hold [right], sorted. */
    fun contacts(
        firmId: UUID,
        clientId: UUID,
        right: String,
    ): List<String>
}

/** [PortalDirectory] over the `portal_access` projection (row-level security: the caller's firm only). */
class JdbcPortalDirectory(
    private val jdbc: JdbcClient,
) : PortalDirectory {
    override fun holds(
        firmId: UUID,
        accountSub: String,
        clientId: UUID,
        right: String,
        entityId: UUID?,
    ): Boolean =
        jdbc
            .sql(
                "select count(*) from portal_access where firm_id = ? and account_sub = ? and client_id = ? and ? = any(rights) " +
                    "and (cast(? as text) is null or cardinality(entity_ids) = 0 or cast(? as text) = any(entity_ids))",
            ).params(firmId, accountSub, clientId, right, entityId?.toString(), entityId?.toString())
            .query(Int::class.java)
            .single() > 0

    override fun grants(
        firmId: UUID,
        accountSub: String,
        right: String,
    ): List<PortalGrant> =
        jdbc
            .sql(
                "select client_id, entity_ids from portal_access where firm_id = ? and account_sub = ? and ? = any(rights) " +
                    "order by client_id, access_id",
            ).params(firmId, accountSub, right)
            .query { rs, _ ->
                PortalGrant(
                    rs.getObject("client_id", UUID::class.java),
                    (rs.getArray("entity_ids").array as Array<*>).map { it.toString() },
                )
            }.list()

    override fun hasAccess(
        firmId: UUID,
        accountSub: String,
        clientId: UUID,
    ): Boolean =
        jdbc
            .sql("select count(*) from portal_access where firm_id = ? and account_sub = ? and client_id = ?")
            .params(firmId, accountSub, clientId)
            .query(Int::class.java)
            .single() > 0

    override fun contacts(
        firmId: UUID,
        clientId: UUID,
        right: String,
    ): List<String> =
        jdbc
            .sql("select distinct account_sub from portal_access where firm_id = ? and client_id = ? and ? = any(rights) order by 1")
            .params(firmId, clientId, right)
            .query(String::class.java)
            .list()
}
