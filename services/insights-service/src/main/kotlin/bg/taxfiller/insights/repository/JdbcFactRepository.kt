package bg.taxfiller.insights.repository

import bg.taxfiller.insights.model.DeadlineSnapshot
import bg.taxfiller.insights.model.InvoiceSnapshot
import bg.taxfiller.insights.model.ItemSnapshot
import bg.taxfiller.insights.model.JobSnapshot
import bg.taxfiller.insights.model.TimeSnapshot
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** [FactRepository] in PostgreSQL: upserts that keep a row's newest view (`updated_at` = the event's `occurredAt`). */
class JdbcFactRepository(
    private val jdbc: JdbcClient,
) : FactRepository {
    override fun saveJob(job: JobSnapshot) {
        jdbc
            .sql(SAVE_JOB)
            .param("firm", job.firmId)
            .param("job", job.jobId)
            .param("client", job.clientId)
            .param("status", job.status)
            .param("statusKnown", job.status != null)
            .param("preparer", job.preparerId)
            .param("reviewer", job.reviewerId)
            .param("due", job.due)
            .param("membersKnown", job.membersKnown)
            .param("at", Timestamp.from(job.at))
            .update()
    }

    override fun saveDeadline(deadline: DeadlineSnapshot) {
        jdbc
            .sql(SAVE_DEADLINE)
            .param("firm", deadline.firmId)
            .param("deadline", deadline.deadlineId)
            .param("job", deadline.jobId)
            .param("client", deadline.clientId)
            .param("state", deadline.state)
            .param("days", deadline.days)
            .param("due", deadline.due)
            .param("at", Timestamp.from(deadline.at))
            .update()
    }

    override fun saveInvoice(invoice: InvoiceSnapshot) {
        jdbc
            .sql(SAVE_INVOICE)
            .param("firm", invoice.firmId)
            .param("invoice", invoice.invoiceId)
            .param("client", invoice.clientId)
            .param("status", invoice.status)
            .param("days", invoice.daysOverdue)
            .param("at", Timestamp.from(invoice.at))
            .update()
    }

    override fun saveWeek(week: TimeSnapshot) {
        jdbc
            .sql(SAVE_WEEK)
            .param("firm", week.firmId)
            .param("member", week.memberId)
            .param("week", week.week)
            .param("state", week.state)
            .param("minutes", week.minutes)
            .param("at", Timestamp.from(week.at))
            .update()
    }

    override fun saveItem(item: ItemSnapshot) {
        jdbc
            .sql(SAVE_ITEM)
            .param("firm", item.firmId)
            .param("kind", item.kind)
            .param("ref", item.refId)
            .param("client", item.clientId)
            .param("member", item.memberId)
            .param("state", item.state)
            .param("due", item.due)
            .param("at", Timestamp.from(item.at))
            .update()
    }

    override fun touched(
        firmId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into projection_state (firm_id, last_event_at) values (:firm, :at)
                on conflict (firm_id) do update set last_event_at = greatest(projection_state.last_event_at, excluded.last_event_at)
                """.trimIndent(),
            ).param("firm", firmId)
            .param("at", Timestamp.from(at))
            .update()
    }

    private companion object {
        val SAVE_JOB =
            """
            insert into job_fact (firm_id, job_id, client_id, status, preparer_id, reviewer_id, due, updated_at)
            values (:firm, :job, cast(:client as uuid), coalesce(cast(:status as text), 'waiting'), cast(:preparer as text),
                    cast(:reviewer as text), cast(:due as date), :at)
            on conflict (firm_id, job_id) do update set
                client_id = coalesce(excluded.client_id, job_fact.client_id),
                status = case when :statusKnown then excluded.status else job_fact.status end,
                preparer_id = case when :membersKnown then excluded.preparer_id else job_fact.preparer_id end,
                reviewer_id = case when :membersKnown then excluded.reviewer_id else job_fact.reviewer_id end,
                due = case when :membersKnown then excluded.due else job_fact.due end,
                updated_at = excluded.updated_at
            where job_fact.updated_at <= excluded.updated_at
            """.trimIndent()

        val SAVE_DEADLINE =
            """
            insert into deadline_fact (firm_id, deadline_id, job_id, client_id, state, days, due, updated_at)
            values (:firm, :deadline, cast(:job as uuid),
                    coalesce(cast(:client as uuid),
                        (select j.client_id from job_fact j where j.firm_id = :firm and j.job_id = cast(:job as uuid))),
                    :state, :days, cast(:due as date), :at)
            on conflict (firm_id, deadline_id) do update set
                job_id = coalesce(excluded.job_id, deadline_fact.job_id),
                client_id = coalesce(excluded.client_id, deadline_fact.client_id),
                state = excluded.state, days = excluded.days, due = excluded.due, updated_at = excluded.updated_at
            where deadline_fact.updated_at <= excluded.updated_at
            """.trimIndent()

        val SAVE_INVOICE =
            """
            insert into invoice_fact (firm_id, invoice_id, client_id, status, days_overdue, updated_at)
            values (:firm, :invoice, :client, :status, cast(:days as integer), :at)
            on conflict (firm_id, invoice_id) do update set
                status = excluded.status, days_overdue = excluded.days_overdue, updated_at = excluded.updated_at
            where invoice_fact.updated_at <= excluded.updated_at
            """.trimIndent()

        val SAVE_WEEK =
            """
            insert into time_fact (firm_id, member_id, week, state, minutes, updated_at)
            values (:firm, :member, :week, :state, cast(:minutes as integer), :at)
            on conflict (firm_id, member_id, week) do update set
                state = excluded.state, minutes = coalesce(excluded.minutes, time_fact.minutes),
                updated_at = excluded.updated_at
            where time_fact.updated_at <= excluded.updated_at
            """.trimIndent()

        val SAVE_ITEM =
            """
            insert into today_item (firm_id, kind, ref_id, client_id, member_id, state, due, updated_at)
            values (:firm, :kind, :ref, cast(:client as uuid), cast(:member as text), :state, cast(:due as date), :at)
            on conflict (firm_id, kind, ref_id) do update set
                client_id = coalesce(excluded.client_id, today_item.client_id),
                member_id = coalesce(excluded.member_id, today_item.member_id),
                state = case when today_item.updated_at <= excluded.updated_at then excluded.state else today_item.state end,
                due = case when today_item.updated_at <= excluded.updated_at then coalesce(excluded.due, today_item.due)
                      else today_item.due end,
                updated_at = greatest(today_item.updated_at, excluded.updated_at)
            """.trimIndent()
    }
}
