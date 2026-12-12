package bg.taxfiller.notification.repository

import bg.taxfiller.notification.entity.DigestEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** An account whose digest may be due: the hour it chose and the Sofia date of the last digest claimed. */
data class DigestCandidate(
    val accountId: UUID,
    val hour: Int,
    val lastDay: LocalDate?,
)

/** The digest choice of each account and the claim that keeps two replicas from sending the same day's digest twice (AF20). */
interface DigestRepository {
    fun find(accountId: UUID): DigestEntity?

    /** Switches the digest on at [hour], keeping the date of the last one. */
    fun save(
        accountId: UUID,
        hour: Int,
        now: Instant,
    )

    fun remove(accountId: UUID): Boolean

    /**
     * Accounts whose hour is [localHour] or earlier, with no digest claimed for [today], that have an e-mail waiting
     * from before today's digest time (with an hour of margin: the caller checks the exact moment).
     */
    fun candidates(
        localHour: Int,
        today: LocalDate,
        limit: Int,
    ): List<DigestCandidate>

    /** One conditional update: true for the one caller that moved `last_day` to [today]. */
    fun claim(
        accountId: UUID,
        today: LocalDate,
    ): Boolean

    /** Gives a claim back after a failed send (only when `last_day` is still [today]). */
    fun unclaim(
        accountId: UUID,
        today: LocalDate,
        previous: LocalDate?,
    )
}

class JdbcDigestRepository(
    private val jdbc: JdbcClient,
) : DigestRepository {
    override fun find(accountId: UUID): DigestEntity? =
        jdbc
            .sql("select account_id, hour, last_day from notification_digest where account_id = ?")
            .param(accountId)
            .query { rs, _ ->
                DigestEntity(rs.getObject("account_id", UUID::class.java), rs.getInt("hour"), rs.getDate("last_day")?.toLocalDate())
            }.optional()
            .orElse(null)

    override fun save(
        accountId: UUID,
        hour: Int,
        now: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into notification_digest (account_id, hour, updated_at) values (?, ?, ?)
                on conflict (account_id) do update set hour = excluded.hour, updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(accountId, hour, Timestamp.from(now))
            .update()
    }

    override fun remove(accountId: UUID): Boolean =
        jdbc.sql("delete from notification_digest where account_id = ?").param(accountId).update() == 1

    override fun candidates(
        localHour: Int,
        today: LocalDate,
        limit: Int,
    ): List<DigestCandidate> =
        jdbc
            .sql(
                """
                select d.account_id, d.hour, d.last_day from notification_digest d
                where d.hour <= ? and (d.last_day is null or d.last_day < ?)
                  and exists (
                      select 1 from notification_delivery h
                      where h.account_id = d.account_id and h.status = 'held'
                        and h.created_at < ((cast(? as date) + make_interval(hours => d.hour + 1)) at time zone 'Europe/Sofia')
                  )
                order by d.hour, d.account_id
                limit ?
                """.trimIndent(),
            ).params(localHour, java.sql.Date.valueOf(today), java.sql.Date.valueOf(today), limit)
            .query { rs, _ ->
                DigestCandidate(rs.getObject("account_id", UUID::class.java), rs.getInt("hour"), rs.getDate("last_day")?.toLocalDate())
            }.list()

    override fun claim(
        accountId: UUID,
        today: LocalDate,
    ): Boolean =
        jdbc
            .sql(
                """
                update notification_digest set last_day = ?
                where account_id = ? and (last_day is null or last_day < ?)
                """.trimIndent(),
            ).params(java.sql.Date.valueOf(today), accountId, java.sql.Date.valueOf(today))
            .update() == 1

    override fun unclaim(
        accountId: UUID,
        today: LocalDate,
        previous: LocalDate?,
    ) {
        jdbc
            .sql("update notification_digest set last_day = ? where account_id = ? and last_day = ?")
            .params(previous?.let { java.sql.Date.valueOf(it) }, accountId, java.sql.Date.valueOf(today))
            .update()
    }
}
