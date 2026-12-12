package bg.taxfiller.notification.repository

import bg.taxfiller.notification.entity.PreferenceEntity
import bg.taxfiller.notification.entity.SettingEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Time
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Reads and writes one account's notification preferences. */
interface PreferenceRepository {
    fun find(accountId: UUID): PreferenceEntity?

    fun settings(accountId: UUID): List<SettingEntity>

    fun save(
        preference: PreferenceEntity,
        at: Instant,
    )

    fun saveSetting(
        accountId: UUID,
        setting: SettingEntity,
        at: Instant,
    )

    /** Drops the account's own choice of one channel, so the firm's or the catalogue's default applies again (AF20). */
    fun deleteSetting(
        accountId: UUID,
        eventKey: String,
        channel: String,
    )
}

class JdbcPreferenceRepository(
    private val jdbc: JdbcClient,
) : PreferenceRepository {
    override fun find(accountId: UUID): PreferenceEntity? =
        jdbc
            .sql("select account_id, locale, quiet_start, quiet_end from notification_preference where account_id = ?")
            .param(accountId)
            .query { rs, _ ->
                PreferenceEntity(
                    rs.getObject("account_id", UUID::class.java),
                    rs.getString("locale"),
                    rs.getTime("quiet_start")?.toLocalTime(),
                    rs.getTime("quiet_end")?.toLocalTime(),
                )
            }.optional()
            .orElse(null)

    override fun settings(accountId: UUID): List<SettingEntity> =
        jdbc
            .sql("select event_key, channel, enabled from notification_setting where account_id = ? order by event_key, channel")
            .param(accountId)
            .query { rs, _ -> SettingEntity(rs.getString("event_key"), rs.getString("channel"), rs.getBoolean("enabled")) }
            .list()

    override fun save(
        preference: PreferenceEntity,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into notification_preference (account_id, locale, quiet_start, quiet_end, updated_at)
                values (?, ?, ?, ?, ?)
                on conflict (account_id) do update
                    set locale = excluded.locale, quiet_start = excluded.quiet_start, quiet_end = excluded.quiet_end,
                        updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(
                preference.accountId,
                preference.locale,
                preference.quietStart?.let(Time::valueOf),
                preference.quietEnd?.let(Time::valueOf),
                Timestamp.from(at),
            ).update()
    }

    override fun saveSetting(
        accountId: UUID,
        setting: SettingEntity,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into notification_setting (account_id, event_key, channel, enabled, updated_at)
                values (?, ?, ?, ?, ?)
                on conflict (account_id, event_key, channel) do update
                    set enabled = excluded.enabled, updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(accountId, setting.eventKey, setting.channel, setting.enabled, Timestamp.from(at))
            .update()
    }

    override fun deleteSetting(
        accountId: UUID,
        eventKey: String,
        channel: String,
    ) {
        jdbc
            .sql("delete from notification_setting where account_id = ? and event_key = ? and channel = ?")
            .params(accountId, eventKey, channel)
            .update()
    }
}
