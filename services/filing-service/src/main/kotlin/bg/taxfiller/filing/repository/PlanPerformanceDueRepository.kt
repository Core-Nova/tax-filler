package bg.taxfiller.filing.repository

import bg.taxfiller.filing.model.PlanPerformanceDue
import bg.taxfiller.filing.model.PreparedReturn
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Storage of `plan_performance_due` (V40): prepared returns still to be told to billing-service. */
interface PlanPerformanceDueRepository {
    /**
     * Joins the caller's transaction. A case prepared again replaces its row and makes it due now (a plan bought since
     * the first preparation is then marked too; billing keeps every first mark).
     */
    fun upsert(
        caseId: UUID,
        prepared: PreparedReturn,
    )

    /**
     * Claims up to [limit] open rows due by [now] in one statement: each is leased until [leaseUntil] (its
     * `next_attempt_at`), so another replica skips it while this one calls billing outside any transaction, and a
     * crashed sender's rows come back after the lease.
     */
    fun claimDue(
        now: Instant,
        leaseUntil: Instant,
        limit: Int,
    ): List<PlanPerformanceDue>

    /**
     * Closes the row of [due] with [outcome] (`sent`, `not_taken`, `gave_up`), unless the case was prepared again since
     * it was claimed (then the new preparation stays due).
     */
    fun markDone(
        due: PlanPerformanceDue,
        at: Instant,
        outcome: String,
    )

    /** Counts a failed attempt of [due] and makes it due again at [nextAttemptAt] (same guard as [markDone]). */
    fun markFailed(
        due: PlanPerformanceDue,
        nextAttemptAt: Instant,
    )

    fun purgeDoneBefore(cutoff: Instant): Int
}

@Repository
class JdbcPlanPerformanceDueRepository(
    private val jdbc: JdbcClient,
) : PlanPerformanceDueRepository {
    override fun upsert(
        caseId: UUID,
        prepared: PreparedReturn,
    ) {
        val at = Timestamp.from(prepared.preparedAt)
        jdbc
            .sql(
                """
                insert into plan_performance_due (case_id, account_id, tax_year, country, prepared_at, next_attempt_at)
                values (?, ?, ?, ?, ?, ?)
                on conflict (case_id) do update
                   set account_id = excluded.account_id, tax_year = excluded.tax_year, country = excluded.country,
                       prepared_at = excluded.prepared_at, next_attempt_at = excluded.next_attempt_at, attempts = 0,
                       done_at = null, outcome = null
                """.trimIndent(),
            ).params(caseId, prepared.accountId, prepared.taxYear, prepared.country, at, at)
            .update()
    }

    override fun claimDue(
        now: Instant,
        leaseUntil: Instant,
        limit: Int,
    ): List<PlanPerformanceDue> =
        jdbc
            .sql(
                """
                update plan_performance_due set next_attempt_at = ?
                 where case_id in (select case_id from plan_performance_due
                                    where done_at is null and next_attempt_at <= ?
                                    order by next_attempt_at, case_id
                                    limit ? for update skip locked)
                returning case_id, account_id, tax_year, country, prepared_at, attempts
                """.trimIndent(),
            ).params(Timestamp.from(leaseUntil), Timestamp.from(now), limit)
            .query { rs, _ ->
                PlanPerformanceDue(
                    rs.getObject("case_id", UUID::class.java),
                    PreparedReturn(
                        rs.getObject("account_id", UUID::class.java),
                        rs.getInt("tax_year"),
                        rs.getString("country"),
                        rs.getTimestamp("prepared_at").toInstant(),
                    ),
                    rs.getInt("attempts"),
                )
            }.list()

    override fun markDone(
        due: PlanPerformanceDue,
        at: Instant,
        outcome: String,
    ) {
        jdbc
            .sql("update plan_performance_due set done_at = ?, outcome = ? where case_id = ? and prepared_at = ? and done_at is null")
            .params(Timestamp.from(at), outcome, due.caseId, Timestamp.from(due.prepared.preparedAt))
            .update()
    }

    override fun markFailed(
        due: PlanPerformanceDue,
        nextAttemptAt: Instant,
    ) {
        jdbc
            .sql(
                """
                update plan_performance_due set attempts = ?, next_attempt_at = ?
                 where case_id = ? and prepared_at = ? and done_at is null
                """.trimIndent(),
            ).params(due.attempts + 1, Timestamp.from(nextAttemptAt), due.caseId, Timestamp.from(due.prepared.preparedAt))
            .update()
    }

    override fun purgeDoneBefore(cutoff: Instant): Int =
        jdbc.sql("delete from plan_performance_due where done_at is not null and done_at < ?").param(Timestamp.from(cutoff)).update()
}
