package bg.taxfiller.billing.repository

import bg.taxfiller.billing.entity.RecordRow
import bg.taxfiller.billing.model.PortalGrantView
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.util.UUID

/**
 * Who is on the other side of an invoice, from the access projection: portal contacts (`portal_access`, practice's
 * `practice.portal.access_changed.v1`) and members identity reported deactivated (`member_status`).
 */
interface PortalDirectory {
    /** The portal accesses of [accountSub] in [firmId]: client groups and the entities each names. */
    fun grants(
        firmId: UUID,
        accountSub: String,
    ): List<PortalGrantView>

    /**
     * The account ids of [clientId]'s portal contacts whose access covers [entityId] (any entity when null), sorted;
     * with a [right] (`pay`), only those whose access holds it.
     */
    fun contacts(
        firmId: UUID,
        clientId: UUID,
        entityId: String?,
        right: String? = null,
    ): List<String>

    /** Account ids among [subs] that identity reported deactivated in [firmId]. */
    fun inactiveAmong(
        firmId: UUID,
        subs: Collection<String>,
    ): Set<String>
}

/** Invoices as portal contacts see them: never drafts. */
fun interface PortalInvoices {
    /** One page (plus one row more) of the non-draft invoices [grants] cover, newest first. */
    fun page(
        firmId: UUID,
        grants: List<PortalGrantView>,
        offset: Int,
        limit: Int,
    ): List<RecordRow>
}

class JdbcPortalRepository(
    private val jdbc: JdbcClient,
) : PortalDirectory,
    PortalInvoices {
    override fun grants(
        firmId: UUID,
        accountSub: String,
    ): List<PortalGrantView> =
        jdbc
            .sql("select client_id, entity_ids from portal_access where firm_id = ? and account_sub = ? order by client_id")
            .params(firmId, accountSub)
            .query { rs, _ ->
                PortalGrantView(
                    rs.getObject("client_id", UUID::class.java),
                    (rs.getArray("entity_ids").array as Array<*>).filterIsInstance<String>().toSet(),
                )
            }.list()

    override fun contacts(
        firmId: UUID,
        clientId: UUID,
        entityId: String?,
        right: String?,
    ): List<String> =
        jdbc
            .sql(
                "select distinct account_sub from portal_access where firm_id = ? and client_id = ? " +
                    "and (cast(? as text) is null or cardinality(entity_ids) = 0 or cast(? as text) = any(entity_ids)) " +
                    "and (cast(? as text) is null or cast(? as text) = any(rights)) order by 1",
            ).params(firmId, clientId, entityId, entityId, right, right)
            .query(String::class.java)
            .list()

    override fun inactiveAmong(
        firmId: UUID,
        subs: Collection<String>,
    ): Set<String> {
        if (subs.isEmpty()) return emptySet()
        return jdbc
            .sql("select member_sub from member_status where firm_id = :firm and not active and member_sub in (:subs)")
            .param("firm", firmId)
            .param("subs", subs.toList())
            .query(String::class.java)
            .list()
            .toSet()
    }

    override fun page(
        firmId: UUID,
        grants: List<PortalGrantView>,
        offset: Int,
        limit: Int,
    ): List<RecordRow> {
        val byClient = grants.groupBy { it.clientId }
        if (byClient.isEmpty()) return emptyList()
        val params = mutableMapOf<String, Any?>("firm" to firmId, "limit" to limit + 1, "offset" to offset)
        val covered =
            byClient.entries.mapIndexed { i, (clientId, accesses) ->
                params["c$i"] = clientId
                if (accesses.any { it.entityIds.isEmpty() }) {
                    "t.client_id = :c$i"
                } else {
                    params["e$i"] = accesses.flatMap { it.entityIds }.distinct()
                    "(t.client_id = :c$i and ((t.data ->> 'entityId') is null or t.data ->> 'entityId' in (:e$i)))"
                }
            }
        return jdbc
            .sql(
                "select $COLUMNS from invoice t where t.firm_id = :firm and t.status <> 'draft' and (${covered.joinToString(" or ")}) " +
                    "order by t.created_at desc, t.id desc limit :limit offset :offset",
            ).params(params)
            .query(::row)
            .list()
    }

    private fun row(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): RecordRow =
        RecordRow(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            version = rs.getInt("version"),
            status = rs.getString("status"),
            data = rs.getString("data"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
        )

    private companion object {
        const val COLUMNS = "t.id, t.firm_id, t.client_id, t.version, t.status, t.data::text as data, t.created_at, t.updated_at"
    }
}
