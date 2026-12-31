package bg.taxfiller.identity.repository

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.time.Instant
import java.util.UUID

/**
 * Who was a partner of a firm lately, and whom its workspace holds: what the deletion of a firm asks (V48). Whoever stopped
 * being a partner has `membership.partner_until` (V32, set by a trigger).
 */
@Repository
class FirmPartnerRepository(
    private val jdbc: JdbcClient,
) {
    /** The accounts, not deleted, that are active partners of the firm or were at any time since [since]. */
    fun partnersSince(
        firmId: UUID,
        since: Instant,
    ): List<UUID> =
        jdbc
            .sql(
                """
                select m.user_id from membership m join app_user u on u.id = m.user_id
                 where m.firm_id = ? and u.status <> 'deleted' and ($WAS_PARTNER)
                 order by m.user_id
                """.trimIndent(),
            ).params(firmId, pgTime(since))
            .query(UUID::class.java)
            .list()

    /** Whether anybody but [userId] is an active partner, or was since [since]; a deleted account counts too. */
    fun hadAnotherPartner(
        firmId: UUID,
        userId: UUID,
        since: Instant,
    ): Boolean =
        jdbc
            .sql("select exists (select 1 from membership m where m.firm_id = ? and ($WAS_PARTNER) and m.user_id <> ?)")
            .params(firmId, pgTime(since), userId)
            .query(Boolean::class.java)
            .single()

    /**
     * The managed taxpayers the firm's workspace holds that nobody claimed, their rows locked, and every open claim on them
     * cancelled: from here on none of them can become a person's own while the services delete their returns.
     */
    fun closeWorkspaceClients(firmId: UUID): List<UUID> {
        val held =
            jdbc
                .sql("select id from taxpayer where kind = 'managed' and workspace_id = ? order by id for update")
                .param(firmId)
                .query(UUID::class.java)
                .list()
        jdbc
            .sql(
                "update client_claim set status = 'cancelled' where status = 'open' " +
                    "and taxpayer_id in (select id from taxpayer where kind = 'managed' and workspace_id = ?)",
            ).param(firmId)
            .update()
        return held
    }

    private companion object {
        const val WAS_PARTNER = "(m.status = 'active' and 'partner' = any (m.roles)) or m.partner_until >= ?"
    }
}
