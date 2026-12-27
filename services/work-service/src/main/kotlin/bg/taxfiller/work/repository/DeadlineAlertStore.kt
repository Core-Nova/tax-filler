package bg.taxfiller.work.repository

import bg.taxfiller.work.entity.RecordRow
import bg.taxfiller.work.model.AlertedDeadline
import bg.taxfiller.work.repository.JdbcRecordRepository.Companion.COLUMNS
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** What the deadline reminders (TX30) read and note down beyond the record tables. */
interface DeadlineAlertStore {
    /** The firms with an open deadline up to [until] or with an alert that may be over (the sweep: no firm bound). */
    fun firmsToCheck(until: LocalDate): List<UUID>

    /** The firm's open deadlines with a date from [from] to [until], earliest first (the firm bound). */
    fun open(
        firmId: UUID,
        from: LocalDate,
        until: LocalDate,
    ): List<RecordRow>

    /** Notes that [step] was told about [deadline]; false when it had been already. */
    fun markSent(
        firmId: UUID,
        deadline: AlertedDeadline,
        step: Int,
        at: Instant,
    ): Boolean

    /** Alerted deadlines that are met, deleted or have another date now; their notes are deleted. One marked missed stays missed. */
    fun takeOver(firmId: UUID): List<AlertedDeadline>
}

class JdbcDeadlineAlertStore(
    private val jdbc: JdbcClient,
) : DeadlineAlertStore {
    override fun firmsToCheck(until: LocalDate): List<UUID> {
        jdbc
            .sql("select set_config('app.deadline_sweep', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql(
                "select firm_id from deadline where status = 'upcoming' and data ->> 'due' <= ? " +
                    "union select firm_id from deadline_alert order by 1",
            ).params(until.toString())
            .query(UUID::class.java)
            .list()
    }

    override fun open(
        firmId: UUID,
        from: LocalDate,
        until: LocalDate,
    ): List<RecordRow> =
        jdbc
            .sql(
                "select $COLUMNS from deadline t where t.firm_id = ? and t.status = 'upcoming' " +
                    "and t.data ->> 'due' between ? and ? order by t.data ->> 'due', t.id",
            ).params(firmId, from.toString(), until.toString())
            .query { rs, _ -> JdbcRecordRepository.readRow(rs) }
            .list()

    override fun markSent(
        firmId: UUID,
        deadline: AlertedDeadline,
        step: Int,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into deadline_alert (firm_id, deadline_id, due, step, job_id, client_id, sent_at) " +
                    "values (:firm, :deadline, :due, :step, cast(:job as uuid), cast(:client as uuid), :at) on conflict do nothing",
            ).param("firm", firmId)
            .param("deadline", deadline.id)
            .param("due", Date.valueOf(deadline.due))
            .param("step", step)
            .param("job", deadline.jobId?.toString())
            .param("client", deadline.clientId?.toString())
            .param("at", Timestamp.from(at))
            .update() > 0

    override fun takeOver(firmId: UUID): List<AlertedDeadline> =
        jdbc
            .sql(
                """
                delete from deadline_alert a where a.firm_id = :firm and not exists (
                    select 1 from deadline d where d.firm_id = a.firm_id and d.id = a.deadline_id
                        and d.status in ('upcoming', 'missed') and d.data ->> 'due' = to_char(a.due, 'YYYY-MM-DD'))
                returning a.deadline_id, a.due, a.job_id, a.client_id
                """.trimIndent(),
            ).param("firm", firmId)
            .query { rs, _ ->
                AlertedDeadline(
                    rs.getObject("deadline_id", UUID::class.java),
                    rs.getObject("due", LocalDate::class.java),
                    rs.getObject("job_id", UUID::class.java),
                    rs.getObject("client_id", UUID::class.java),
                )
            }.list()
            .distinctBy { it.id }
}
