package bg.taxfiller.filing.repository

import bg.taxfiller.filing.model.IdleCase
import bg.taxfiller.filing.model.OpenCase
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** `reminder_log` and the idle-case query. The claims are single statements, so two callers cannot both win. */
@Repository
class ReminderRepository(
    private val jdbc: JdbcClient,
) {
    /** True when this is the first request of [kind] for [subject], or the last one is older than [notAfter]. */
    fun claimOnce(
        subject: UUID,
        kind: String,
        now: Instant,
        notAfter: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                insert into reminder_log (subject, kind, marker) values (?, ?, ?)
                on conflict (subject, kind) do update set marker = excluded.marker where reminder_log.marker <= ?
                """.trimIndent(),
            ).params(subject, kind, Timestamp.from(now), Timestamp.from(notAfter))
            .update() == 1

    /** True when [kind] was not yet requested for this [lastActivity] of the case (new activity makes a new reminder possible). */
    fun claimForActivity(
        subject: UUID,
        kind: String,
        lastActivity: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                insert into reminder_log (subject, kind, marker) values (?, ?, ?)
                on conflict (subject, kind) do update set marker = excluded.marker where reminder_log.marker < excluded.marker
                """.trimIndent(),
            ).params(subject, kind, Timestamp.from(lastActivity))
            .update() == 1

    /** Undoes a claim whose request could not be published, so the next sweep tries again. */
    fun release(
        subject: UUID,
        kind: String,
    ) {
        jdbc.sql("delete from reminder_log where subject = ? and kind = ?").params(subject, kind).update()
    }

    /** Open (`in_progress`) cases last changed between [from] (exclusive) and [to] (inclusive), oldest first. */
    fun idleCases(
        from: Instant,
        to: Instant,
        limit: Int,
    ): List<IdleCase> =
        jdbc
            .sql(
                """
                select id, taxpayer_id, updated_at from tax_case
                 where status = 'in_progress' and updated_at > ? and updated_at <= ?
                 order by updated_at limit ?
                """.trimIndent(),
            ).params(Timestamp.from(from), Timestamp.from(to), limit)
            .query { rs, _ ->
                IdleCase(
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("taxpayer_id", UUID::class.java),
                    rs.getTimestamp("updated_at").toInstant(),
                )
            }.list()

    /** The tax years that have an open (`in_progress`) case. */
    fun openTaxYears(): List<Int> =
        jdbc.sql("select distinct tax_year from tax_case where status = 'in_progress' order by tax_year").query(Int::class.java).list()

    /** Open cases of [taxYear] with no `reminder_log` row of [kind] at [marker] or later (so claimed ones never fill a batch). */
    fun openCasesUnclaimed(
        taxYear: Int,
        kind: String,
        marker: Instant,
        limit: Int,
    ): List<OpenCase> =
        jdbc
            .sql(
                """
                select c.id, c.taxpayer_id from tax_case c
                 where c.status = 'in_progress' and c.tax_year = ?
                   and not exists (select 1 from reminder_log r where r.subject = c.id and r.kind = ? and r.marker >= ?)
                 order by c.id limit ?
                """.trimIndent(),
            ).params(taxYear, kind, Timestamp.from(marker), limit)
            .query { rs, _ -> OpenCase(rs.getObject("id", UUID::class.java), rs.getObject("taxpayer_id", UUID::class.java), taxYear) }
            .list()
}
