package bg.taxfiller.admin.repository

import bg.taxfiller.admin.entity.FlagHistoryEntity
import bg.taxfiller.admin.entity.FlagValueEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.time.OffsetDateTime
import java.time.ZoneOffset

private fun ResultSet.instant(column: String) = getObject(column, OffsetDateTime::class.java).toInstant()

/** PostgreSQL implementation of the value reader and writer. */
class JdbcFlagValueRepository(
    private val jdbc: JdbcClient,
) : FlagValueReader,
    FlagValueWriter {
    override fun findAll(environment: String): List<FlagValueEntity> =
        jdbc
            .sql("select flag_key, environment, rule::text as rule, updated_by, updated_at from flag_value where environment = ?")
            .param(environment)
            .query(::value)
            .list()

    override fun find(
        flagKey: String,
        environment: String,
    ): FlagValueEntity? =
        jdbc
            .sql(
                "select flag_key, environment, rule::text as rule, updated_by, updated_at from flag_value " +
                    "where flag_key = ? and environment = ?",
            ).params(flagKey, environment)
            .query(::value)
            .optional()
            .orElse(null)

    override fun upsert(entity: FlagValueEntity) {
        jdbc
            .sql(
                """
                insert into flag_value (flag_key, environment, rule, updated_by, updated_at)
                values (?, ?, ?::jsonb, ?, ?)
                on conflict (flag_key, environment)
                do update set rule = excluded.rule, updated_by = excluded.updated_by, updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(
                entity.flagKey,
                entity.environment,
                entity.rule,
                entity.updatedBy,
                OffsetDateTime.ofInstant(entity.updatedAt, ZoneOffset.UTC),
            ).update()
    }

    private fun value(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = FlagValueEntity(
        flagKey = rs.getString("flag_key"),
        environment = rs.getString("environment"),
        rule = rs.getString("rule"),
        updatedBy = rs.getString("updated_by"),
        updatedAt = rs.instant("updated_at"),
    )
}

/** PostgreSQL implementation of the history reader and writer. */
class JdbcFlagHistoryRepository(
    private val jdbc: JdbcClient,
) : FlagHistoryReader,
    FlagHistoryWriter {
    override fun forFlag(
        flagKey: String,
        environment: String,
        limit: Int,
    ): List<FlagHistoryEntity> =
        jdbc
            .sql(
                """
                select id, flag_key, environment, changed_by, changed_at, old_rule::text as old_rule, new_rule::text as new_rule
                from flag_history where flag_key = ? and environment = ? order by id desc limit ?
                """.trimIndent(),
            ).params(flagKey, environment, limit)
            .query(::entry)
            .list()

    override fun latestRevision(): Long = jdbc.sql("select coalesce(max(id), 0) from flag_history").query(Long::class.java).single()

    override fun append(entry: FlagHistoryEntity): Long =
        jdbc
            .sql(
                """
                insert into flag_history (flag_key, environment, changed_by, changed_at, old_rule, new_rule)
                values (?, ?, ?, ?, ?::jsonb, ?::jsonb) returning id
                """.trimIndent(),
            ).params(
                entry.flagKey,
                entry.environment,
                entry.changedBy,
                OffsetDateTime.ofInstant(entry.changedAt, ZoneOffset.UTC),
                entry.oldRule,
                entry.newRule,
            ).query(Long::class.java)
            .single()

    private fun entry(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = FlagHistoryEntity(
        id = rs.getLong("id"),
        flagKey = rs.getString("flag_key"),
        environment = rs.getString("environment"),
        changedBy = rs.getString("changed_by"),
        changedAt = rs.instant("changed_at"),
        oldRule = rs.getString("old_rule"),
        newRule = rs.getString("new_rule"),
    )
}
