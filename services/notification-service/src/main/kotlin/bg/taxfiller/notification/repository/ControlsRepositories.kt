package bg.taxfiller.notification.repository

import bg.taxfiller.notification.entity.MuteEntity
import bg.taxfiller.notification.entity.SettingEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** The clients and threads an account muted in one firm (AF20). Every call names the firm: a mute never crosses firms. */
interface MuteRepository {
    /** The mutes of [accountId] in [firmId] that have not ended at [now]. */
    fun active(
        accountId: UUID,
        firmId: UUID,
        now: Instant,
    ): List<MuteEntity>

    /** Adds or changes one mute and drops the ones of this account and firm that have ended. */
    fun save(
        accountId: UUID,
        firmId: UUID,
        mute: MuteEntity,
        now: Instant,
    )

    /** False when there was no such mute. */
    fun remove(
        accountId: UUID,
        firmId: UUID,
        kind: String,
        sourceId: UUID,
    ): Boolean
}

/** "Urgent only" per account and firm, and the firm's own defaults for the channel grid (AF20). */
interface FirmSettingsRepository {
    fun urgentOnly(
        accountId: UUID,
        firmId: UUID,
    ): Boolean

    fun setUrgentOnly(
        accountId: UUID,
        firmId: UUID,
        on: Boolean,
        now: Instant,
    )

    fun defaults(firmId: UUID): List<SettingEntity>

    fun saveDefault(
        firmId: UUID,
        setting: SettingEntity,
        now: Instant,
    )

    fun removeDefault(
        firmId: UUID,
        eventKey: String,
        channel: String,
    )
}

class JdbcMuteRepository(
    private val jdbc: JdbcClient,
) : MuteRepository {
    override fun active(
        accountId: UUID,
        firmId: UUID,
        now: Instant,
    ): List<MuteEntity> =
        jdbc
            .sql(
                """
                select kind, source_id, until from notification_mute
                where account_id = ? and firm_id = ? and (until is null or until > ?)
                order by created_at, source_id
                """.trimIndent(),
            ).params(accountId, firmId, Timestamp.from(now))
            .query { rs, _ ->
                MuteEntity(rs.getString("kind"), rs.getObject("source_id", UUID::class.java), rs.getTimestamp("until")?.toInstant())
            }.list()

    override fun save(
        accountId: UUID,
        firmId: UUID,
        mute: MuteEntity,
        now: Instant,
    ) {
        jdbc
            .sql("delete from notification_mute where account_id = ? and firm_id = ? and until <= ?")
            .params(accountId, firmId, Timestamp.from(now))
            .update()
        jdbc
            .sql(
                """
                insert into notification_mute (account_id, firm_id, kind, source_id, until, created_at)
                values (?, ?, ?, ?, ?, ?)
                on conflict (account_id, firm_id, kind, source_id) do update set until = excluded.until
                """.trimIndent(),
            ).params(accountId, firmId, mute.kind, mute.sourceId, mute.until?.let(Timestamp::from), Timestamp.from(now))
            .update()
    }

    override fun remove(
        accountId: UUID,
        firmId: UUID,
        kind: String,
        sourceId: UUID,
    ): Boolean =
        jdbc
            .sql("delete from notification_mute where account_id = ? and firm_id = ? and kind = ? and source_id = ?")
            .params(accountId, firmId, kind, sourceId)
            .update() == 1
}

class JdbcFirmSettingsRepository(
    private val jdbc: JdbcClient,
) : FirmSettingsRepository {
    override fun urgentOnly(
        accountId: UUID,
        firmId: UUID,
    ): Boolean =
        jdbc
            .sql("select count(*) from notification_firm_mode where account_id = ? and firm_id = ? and urgent_only")
            .params(accountId, firmId)
            .query(Int::class.java)
            .single() > 0

    override fun setUrgentOnly(
        accountId: UUID,
        firmId: UUID,
        on: Boolean,
        now: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into notification_firm_mode (account_id, firm_id, urgent_only, updated_at) values (?, ?, ?, ?)
                on conflict (account_id, firm_id) do update set urgent_only = excluded.urgent_only, updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(accountId, firmId, on, Timestamp.from(now))
            .update()
    }

    override fun defaults(firmId: UUID): List<SettingEntity> =
        jdbc
            .sql("select event_key, channel, enabled from notification_firm_default where firm_id = ? order by event_key, channel")
            .param(firmId)
            .query { rs, _ -> SettingEntity(rs.getString("event_key"), rs.getString("channel"), rs.getBoolean("enabled")) }
            .list()

    override fun saveDefault(
        firmId: UUID,
        setting: SettingEntity,
        now: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into notification_firm_default (firm_id, event_key, channel, enabled, updated_at) values (?, ?, ?, ?, ?)
                on conflict (firm_id, event_key, channel) do update
                    set enabled = excluded.enabled, updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(firmId, setting.eventKey, setting.channel, setting.enabled, Timestamp.from(now))
            .update()
    }

    override fun removeDefault(
        firmId: UUID,
        eventKey: String,
        channel: String,
    ) {
        jdbc
            .sql("delete from notification_firm_default where firm_id = ? and event_key = ? and channel = ?")
            .params(firmId, eventKey, channel)
            .update()
    }
}
