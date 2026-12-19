package bg.taxfiller.notification.repository

import bg.taxfiller.notification.model.MuteExport
import bg.taxfiller.notification.model.UrgentOnlyExport
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** Read-only access for the owner's data export: the per-firm records of one account, across every firm. */
interface PreferenceExportRepository {
    /** Every mute of the account, ended ones not yet purged included; ordered by firm, kind, id. */
    fun mutes(accountId: UUID): List<MuteExport>

    /** The "urgent only" rows of the account, ordered by firm. */
    fun urgentOnly(accountId: UUID): List<UrgentOnlyExport>
}

class JdbcPreferenceExportRepository(
    private val jdbc: JdbcClient,
) : PreferenceExportRepository {
    override fun mutes(accountId: UUID): List<MuteExport> =
        jdbc
            .sql(
                "select firm_id, kind, source_id, until from notification_mute where account_id = ? order by firm_id, kind, source_id",
            ).param(accountId)
            .query { rs, _ ->
                MuteExport(
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getString("kind"),
                    rs.getObject("source_id", UUID::class.java),
                    rs.getTimestamp("until")?.toInstant(),
                )
            }.list()

    override fun urgentOnly(accountId: UUID): List<UrgentOnlyExport> =
        jdbc
            .sql("select firm_id, urgent_only from notification_firm_mode where account_id = ? order by firm_id")
            .param(accountId)
            .query { rs, _ -> UrgentOnlyExport(rs.getObject("firm_id", UUID::class.java), rs.getBoolean("urgent_only")) }
            .list()
}
