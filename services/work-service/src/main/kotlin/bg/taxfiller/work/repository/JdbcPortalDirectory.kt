package bg.taxfiller.work.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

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
