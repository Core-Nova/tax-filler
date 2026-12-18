package bg.taxfiller.conversation.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** The firm's inbox settings (AF37): how many hours a first reply may take. Read and written in the firm's transaction. */
interface InboxSettingsStore {
    /** The hours a first reply may take, or null when the firm has set none (no SLA). */
    fun firstReplyHours(firmId: UUID): Int?

    fun saveFirstReplyHours(
        firmId: UUID,
        hours: Int?,
        by: String,
        at: Instant,
    )
}

class JdbcInboxSettings(
    private val jdbc: JdbcClient,
) : InboxSettingsStore {
    override fun firstReplyHours(firmId: UUID): Int? =
        jdbc
            .sql("select first_reply_hours from inbox_settings where firm_id = ?")
            .params(firmId)
            .query { rs, _ -> rs.getObject(1) as? Int }
            .optional()
            .orElse(null)

    override fun saveFirstReplyHours(
        firmId: UUID,
        hours: Int?,
        by: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into inbox_settings (firm_id, first_reply_hours, updated_at, updated_by) values (?, ?, ?, ?) " +
                    "on conflict (firm_id) do update set first_reply_hours = excluded.first_reply_hours, " +
                    "updated_at = excluded.updated_at, updated_by = excluded.updated_by",
            ).params(firmId, hours, OffsetDateTime.ofInstant(at, ZoneOffset.UTC), by)
            .update()
    }
}
