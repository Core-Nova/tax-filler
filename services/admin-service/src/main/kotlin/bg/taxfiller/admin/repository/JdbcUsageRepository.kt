package bg.taxfiller.admin.repository

import bg.taxfiller.admin.entity.DailyTotalEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** PostgreSQL implementation of the counter and processed-event interfaces. */
class JdbcUsageRepository(
    private val jdbc: JdbcClient,
) : UsageCounterWriter,
    UsageCounterReader,
    ProcessedEventStore {
    override fun add(
        day: LocalDate,
        metric: String,
        taxYear: Int?,
        amount: Long,
    ) {
        jdbc
            .sql(
                """
                insert into daily_counter (day, metric, tax_year, count) values (?, ?, ?, ?)
                on conflict (day, metric, tax_year_key) do update set count = daily_counter.count + excluded.count
                """.trimIndent(),
            ).params(day, metric, taxYear, amount)
            .update()
    }

    override fun between(
        from: LocalDate,
        to: LocalDate,
        taxYear: Int?,
    ): List<DailyTotalEntity> =
        jdbc
            .sql(
                """
                select day, metric, sum(count) as count from daily_counter
                where day between ? and ? and (?::int is null or tax_year is null or tax_year = ?::int)
                group by day, metric order by day, metric
                """.trimIndent(),
            ).params(from, to, taxYear, taxYear)
            .query { rs, _ -> DailyTotalEntity(rs.getObject("day", LocalDate::class.java), rs.getString("metric"), rs.getLong("count")) }
            .list()

    override fun markSeen(
        eventId: UUID,
        seenAt: Instant,
    ): Boolean =
        jdbc
            .sql("insert into processed_event (event_id, seen_at) values (?, ?) on conflict (event_id) do nothing")
            .params(eventId, Timestamp.from(seenAt))
            .update() == 1

    override fun purgeBefore(cutoff: Instant): Int =
        jdbc
            .sql("delete from processed_event where seen_at < ?")
            .param(Timestamp.from(cutoff))
            .update()
}
