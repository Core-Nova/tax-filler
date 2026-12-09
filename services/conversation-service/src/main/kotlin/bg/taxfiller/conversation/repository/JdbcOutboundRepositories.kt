package bg.taxfiller.conversation.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** The schedule sweep's cross-firm read of due mail (select only, opened by `app.sweep = 'mail'`). */
class JdbcMailScheduleReader(
    private val jdbc: JdbcClient,
) : MailScheduleReader {
    override fun due(
        now: Instant,
        limit: Int,
    ): List<Pair<UUID, UUID>> {
        jdbc.sql("select set_config('app.sweep', 'mail', true)").query(String::class.java).single()
        return jdbc
            .sql(
                "select firm_id, id from mail where status = 'scheduled' and (data ->> 'sendAt')::timestamptz <= ? " +
                    "order by (data ->> 'sendAt')::timestamptz, id limit ?",
            ).params(Timestamp.from(now), limit)
            .query { rs, _ -> rs.getObject("firm_id", UUID::class.java) to rs.getObject("id", UUID::class.java) }
            .list()
    }
}

/** [PortalContacts] over the `portal_access` projection (row-level security: the caller's firm only). */
class JdbcPortalContacts(
    private val jdbc: JdbcClient,
) : PortalContacts {
    override fun of(
        firmId: UUID,
        clientId: UUID,
    ): List<String> =
        jdbc
            .sql("select distinct account_sub from portal_access where firm_id = ? and client_id = ? order by 1")
            .params(firmId, clientId)
            .query(String::class.java)
            .list()
}
