package bg.taxfiller.practice.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** A power of attorney or KEP certificate that runs out soon; [holderId] is a member's account id, or null (the firm, a contact). */
data class ExpiringItem(
    val type: String,
    val id: UUID,
    val clientId: UUID?,
    val expiresOn: LocalDate,
    val holderId: String?,
)

/** What the expiry sweep reads and records (AF33). Ids and dates only. */
interface AuthorityAlerts {
    /** The firms with a power of attorney or KEP expiring on or before [until]; no firm is bound, a policy opens exactly this. */
    fun firmsExpiringBy(until: LocalDate): List<UUID>

    /** The firm's items expiring on or before [until] (the transaction is bound to the firm). */
    fun expiring(
        firmId: UUID,
        until: LocalDate,
    ): List<ExpiringItem>

    /** The lead of the client group's assignment, or null. */
    fun leadOf(
        firmId: UUID,
        clientId: UUID,
    ): String?

    /** Records that the alert was sent; false when it already was (nothing more to send). */
    fun markSent(
        firmId: UUID,
        item: ExpiringItem,
        threshold: String,
        at: Instant,
    ): Boolean
}

class JdbcAuthorityAlerts(
    private val jdbc: JdbcClient,
) : AuthorityAlerts {
    override fun firmsExpiringBy(until: LocalDate): List<UUID> {
        jdbc
            .sql("select set_config('app.authority_sweep', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql(
                "select firm_id from poa where status in ('active','renewing') and data ->> 'expiresOn' <= :until " +
                    "union select firm_id from kep where status in ('valid','ordered') and data ->> 'expiresOn' <= :until",
            ).param("until", until.toString())
            .query(UUID::class.java)
            .list()
    }

    override fun expiring(
        firmId: UUID,
        until: LocalDate,
    ): List<ExpiringItem> =
        jdbc
            .sql(
                "select 'poa' as type, id, client_id, data ->> 'expiresOn' as expires_on, " +
                    "case when data ->> 'holderKind' = 'member' then data ->> 'holderId' end as holder_id " +
                    "from poa where firm_id = :firm and status in ('active','renewing') and data ->> 'expiresOn' <= :until " +
                    "union all " +
                    "select 'kep', id, case when client_id = id then null else client_id end, data ->> 'expiresOn', " +
                    "case when coalesce(data ->> 'holderKind', 'member') = 'member' then data ->> 'holderId' end " +
                    "from kep where firm_id = :firm and status in ('valid','ordered') and data ->> 'expiresOn' <= :until " +
                    "order by 4, 2",
            ).param("firm", firmId)
            .param("until", until.toString())
            .query { rs, _ ->
                ExpiringItem(
                    rs.getString("type"),
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("client_id", UUID::class.java),
                    LocalDate.parse(rs.getString("expires_on")),
                    rs.getString("holder_id"),
                )
            }.list()

    override fun leadOf(
        firmId: UUID,
        clientId: UUID,
    ): String? =
        jdbc
            .sql("select data ->> 'leadId' from assignment where firm_id = ? and client_id = ?")
            .params(firmId, clientId)
            .query(String::class.java)
            .optional()
            .orElse(null)

    override fun markSent(
        firmId: UUID,
        item: ExpiringItem,
        threshold: String,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into authority_alert (id, firm_id, record_type, record_id, threshold, expires_on, sent_at) " +
                    "values (?, ?, ?, ?, ?, ?, ?) on conflict (firm_id, record_id, threshold, expires_on) do nothing",
            ).params(UUID.randomUUID(), firmId, item.type, item.id, threshold, java.sql.Date.valueOf(item.expiresOn), Timestamp.from(at))
            .update() == 1
}
