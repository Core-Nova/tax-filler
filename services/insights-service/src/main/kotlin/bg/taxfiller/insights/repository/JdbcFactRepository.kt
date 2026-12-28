package bg.taxfiller.insights.repository

import bg.taxfiller.insights.model.AbsenceSnapshot
import bg.taxfiller.insights.model.CapacitySnapshot
import bg.taxfiller.insights.model.DeadlineSnapshot
import bg.taxfiller.insights.model.FeedbackSnapshot
import bg.taxfiller.insights.model.InvoiceSnapshot
import bg.taxfiller.insights.model.ItemSnapshot
import bg.taxfiller.insights.model.JobSnapshot
import bg.taxfiller.insights.model.MeetingSnapshot
import bg.taxfiller.insights.model.MessageSnapshot
import bg.taxfiller.insights.model.RequestSnapshot
import bg.taxfiller.insights.model.SearchDocSnapshot
import bg.taxfiller.insights.model.TimeEntrySnapshot
import bg.taxfiller.insights.model.TimeSnapshot
import bg.taxfiller.insights.model.TriageSnapshot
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
            .param("budget", job.budgetHours)
            .param("budgetKnown", job.budgetKnown)
            .param("filedOn", job.filedOn)
            .param("at", Timestamp.from(job.at))
            .update()
    }

    override fun saveDeadline(deadline: DeadlineSnapshot) = writeDeadline(SAVE_DEADLINE, deadline)

    override fun closeDeadline(deadline: DeadlineSnapshot) = writeDeadline(CLOSE_DEADLINE, deadline)

    private fun writeDeadline(
        sql: String,
        deadline: DeadlineSnapshot,
    ) {
        jdbc
            .sql(sql)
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
            .param("dueDate", invoice.dueDate)
            .param("issuedOn", invoice.issuedOn)
            .param("paidOn", invoice.paidOn)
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

    override fun saveRequest(request: RequestSnapshot) {
        jdbc
            .sql(SAVE_REQUEST)
            .param("firm", request.firmId)
            .param("request", request.requestId)
            .param("client", request.clientId)
            .param("sentAt", request.sentAt?.let(Timestamp::from))
            .param("completedAt", request.completedAt?.let(Timestamp::from))
            .update()
    }

    override fun saveTriage(triage: TriageSnapshot) {
        jdbc
            .sql(SAVE_TRIAGE)
            .param("firm", triage.firmId)
            .param("item", triage.itemId)
            .param("opened", if (triage.created) Timestamp.from(triage.at) else null)
            .param("state", triage.state)
            .param("assignee", triage.assigneeId)
            .param("client", triage.clientId)
            .param("at", Timestamp.from(triage.at))
            .update()
    }

    override fun saveFeedback(feedback: FeedbackSnapshot) {
        jdbc
            .sql(SAVE_FEEDBACK)
            .param("firm", feedback.firmId)
            .param("feedback", feedback.feedbackId)
            .param("client", feedback.clientId)
            .param("member", feedback.memberId)
            .param("kind", feedback.kind)
            .param("score", feedback.score)
            .param("at", Timestamp.from(feedback.at))
            .update()
    }

    override fun saveMessage(message: MessageSnapshot) {
        jdbc
            .sql(SAVE_MESSAGE)
            .param("firm", message.firmId)
            .param("message", message.messageId)
            .param("thread", message.threadId)
            .param("client", message.clientId)
            .param("direction", if (message.outgoing) "out" else "in")
            .param("member", message.memberId)
            .param("at", Timestamp.from(message.at))
            .update()
    }

    override fun saveTimeEntry(entry: TimeEntrySnapshot) {
        jdbc
            .sql(SAVE_TIME_ENTRY)
            .param("firm", entry.firmId)
            .param("entry", entry.entryId)
            .param("member", entry.memberId)
            .param("day", entry.day)
            .param("minutes", entry.minutes)
            .param("billable", entry.billable)
            .param("job", entry.jobId)
            .param("client", entry.clientId)
            .param("deleted", entry.deleted)
            .param("at", Timestamp.from(entry.at))
            .update()
    }

    override fun saveMeeting(meeting: MeetingSnapshot) {
        jdbc
            .sql(SAVE_MEETING)
            .param("firm", meeting.firmId)
            .param("meeting", meeting.meetingId)
            .param("client", meeting.clientId)
            .param("host", meeting.hostId)
            .param("start", Timestamp.from(meeting.start))
            .param("end", meeting.end?.let(Timestamp::from))
            .param("status", meeting.status)
            .param("deleted", meeting.deleted)
            .param("at", Timestamp.from(meeting.at))
            .update()
    }

    override fun saveCapacity(capacity: CapacitySnapshot) {
        jdbc
            .sql(SAVE_CAPACITY)
            .param("firm", capacity.firmId)
            .param("member", capacity.memberId.orEmpty())
            .param("hours", capacity.weeklyHours)
            .param("at", Timestamp.from(capacity.at))
            .update()
    }

    override fun saveAbsence(absence: AbsenceSnapshot) {
        jdbc
            .sql(SAVE_ABSENCE)
            .param("firm", absence.firmId)
            .param("absence", absence.absenceId)
            .param("membership", absence.membershipId)
            .param("from", absence.from)
            .param("to", absence.to)
            .param("at", Timestamp.from(absence.at))
            .update()
    }

    override fun removeAbsence(
        firmId: UUID,
        absenceId: UUID,
        membershipId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql(REMOVE_ABSENCE)
            .param("firm", firmId)
            .param("absence", absenceId)
            .param("membership", membershipId)
            .param("at", Timestamp.from(at))
            .update()
    }

    override fun saveSearchDoc(doc: SearchDocSnapshot) {
        jdbc
            .sql(SAVE_SEARCH_DOC)
            .param("firm", doc.firmId)
            .param("type", doc.docType)
            .param("doc", doc.docId)
            .param("client", doc.clientId)
            .param("state", doc.state)
            .param("label", doc.label.orEmpty())
            .param("removed", doc.label == null)
            .param("at", Timestamp.from(doc.at))
            .update()
    }

    override fun saveMembership(
        firmId: UUID,
        membershipId: UUID,
        accountSub: String,
    ) {
        jdbc
            .sql(
                """
                insert into member_directory (firm_id, membership_id, account_sub) values (:firm, :membership, :account)
                on conflict (firm_id, membership_id) do update set account_sub = excluded.account_sub
                """.trimIndent(),
            ).param("firm", firmId)
            .param("membership", membershipId)
            .param("account", accountSub)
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
            insert into job_fact (firm_id, job_id, client_id, status, preparer_id, reviewer_id, due, budget_hours, filed_on, updated_at)
            values (:firm, :job, cast(:client as uuid), coalesce(cast(:status as text), 'waiting'), cast(:preparer as text),
                    cast(:reviewer as text), cast(:due as date), cast(:budget as numeric), cast(:filedOn as date), :at)
            on conflict (firm_id, job_id) do update set
                budget_hours = case when :budgetKnown then excluded.budget_hours else job_fact.budget_hours end,
                filed_on = coalesce(excluded.filed_on, job_fact.filed_on),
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

        val CLOSE_DEADLINE =
            """
            insert into deadline_fact (firm_id, deadline_id, job_id, client_id, state, days, due, updated_at)
            values (:firm, :deadline, cast(:job as uuid), cast(:client as uuid), :state, :days, cast(:due as date), :at)
            on conflict (firm_id, deadline_id) do update set state = excluded.state, updated_at = excluded.updated_at
            where deadline_fact.updated_at < excluded.updated_at
            """.trimIndent()

        val SAVE_INVOICE =
            """
            insert into invoice_fact (firm_id, invoice_id, client_id, status, days_overdue, due_date, issued_on, paid_on,
                                      updated_at)
            values (:firm, :invoice, :client, :status, cast(:days as integer), cast(:dueDate as date), cast(:issuedOn as date),
                    cast(:paidOn as date), :at)
            on conflict (firm_id, invoice_id) do update set
                status = case
                    when excluded.status = 'partial' then
                        case when invoice_fact.status in ('issued', 'partial') and invoice_fact.updated_at <= excluded.updated_at
                             then 'partial' else invoice_fact.status end
                    when invoice_fact.status = 'partial' and excluded.status in ('overdue', 'paid', 'credited') then excluded.status
                    when invoice_fact.updated_at <= excluded.updated_at then excluded.status
                    else invoice_fact.status end,
                days_overdue = case
                    when excluded.status = 'partial' then invoice_fact.days_overdue
                    when invoice_fact.status = 'partial' and excluded.status in ('overdue', 'paid', 'credited') then excluded.days_overdue
                    when invoice_fact.updated_at <= excluded.updated_at then excluded.days_overdue
                    else invoice_fact.days_overdue end,
                due_date = coalesce(excluded.due_date, invoice_fact.due_date),
                issued_on = coalesce(excluded.issued_on, invoice_fact.issued_on),
                paid_on = coalesce(excluded.paid_on, invoice_fact.paid_on),
                updated_at = case
                    when excluded.status <> 'partial' or invoice_fact.status in ('issued', 'partial')
                    then greatest(invoice_fact.updated_at, excluded.updated_at) else invoice_fact.updated_at end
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

        val SAVE_TIME_ENTRY =
            """
            insert into time_entry_fact (firm_id, entry_id, member_id, day, minutes, billable, job_id, client_id, deleted, updated_at)
            values (:firm, :entry, :member, :day, :minutes, :billable, cast(:job as uuid), cast(:client as uuid), :deleted, :at)
            on conflict (firm_id, entry_id) do update set
                member_id = excluded.member_id, day = excluded.day, minutes = excluded.minutes, billable = excluded.billable,
                job_id = excluded.job_id, client_id = excluded.client_id, deleted = excluded.deleted,
                updated_at = excluded.updated_at
            where time_entry_fact.updated_at <= excluded.updated_at
            """.trimIndent()

        val SAVE_MEETING =
            """
            insert into meeting_fact (firm_id, meeting_id, client_id, host_id, starts_at, ends_at, status, deleted, updated_at)
            values (:firm, :meeting, cast(:client as uuid), cast(:host as text), :start, cast(:end as timestamptz), :status,
                    :deleted, :at)
            on conflict (firm_id, meeting_id) do update set
                client_id = excluded.client_id, host_id = excluded.host_id, starts_at = excluded.starts_at,
                ends_at = excluded.ends_at, status = excluded.status, deleted = excluded.deleted,
                updated_at = excluded.updated_at
            where meeting_fact.updated_at <= excluded.updated_at
            """.trimIndent()

        val SAVE_CAPACITY =
            """
            insert into capacity_fact (firm_id, member_sub, weekly_hours, updated_at)
            values (:firm, :member, cast(:hours as numeric), :at)
            on conflict (firm_id, member_sub) do update set
                weekly_hours = excluded.weekly_hours, updated_at = excluded.updated_at
            where capacity_fact.updated_at <= excluded.updated_at
            """.trimIndent()

        val SAVE_ABSENCE =
            """
            insert into absence_fact (firm_id, absence_id, membership_id, from_date, to_date, updated_at)
            values (:firm, :absence, :membership, :from, :to, :at)
            on conflict (firm_id, absence_id) do update set
                membership_id = excluded.membership_id, from_date = excluded.from_date, to_date = excluded.to_date,
                updated_at = excluded.updated_at
            where absence_fact.updated_at <= excluded.updated_at and absence_fact.from_date is not null
            """.trimIndent()

        val REMOVE_ABSENCE =
            """
            insert into absence_fact (firm_id, absence_id, membership_id, updated_at) values (:firm, :absence, :membership, :at)
            on conflict (firm_id, absence_id) do update set from_date = null, to_date = null, updated_at = excluded.updated_at
            """.trimIndent()

        /** The label as written, lower-cased and unaccented for trigram matching, and as a full-text vector. */
        val SAVE_SEARCH_DOC =
            """
            insert into search_doc (firm_id, doc_type, doc_id, client_id, state, label, search_text, search_vector, removed, updated_at)
            values (:firm, :type, :doc, cast(:client as uuid), cast(:state as text), :label, lower(public.unaccent(:label)),
                    to_tsvector('simple', lower(public.unaccent(:label))), :removed, :at)
            on conflict (firm_id, doc_type, doc_id) do update set
                client_id = excluded.client_id, state = excluded.state, label = excluded.label,
                search_text = excluded.search_text, search_vector = excluded.search_vector, removed = excluded.removed,
                updated_at = excluded.updated_at
            where search_doc.updated_at <= excluded.updated_at
            """.trimIndent()

        val SAVE_REQUEST =
            """
            insert into request_fact (firm_id, request_id, client_id, sent_at, completed_at, updated_at)
            values (:firm, :request, :client, cast(:sentAt as timestamptz), cast(:completedAt as timestamptz),
                    coalesce(cast(:sentAt as timestamptz), cast(:completedAt as timestamptz)))
            on conflict (firm_id, request_id) do update set
                sent_at = greatest(request_fact.sent_at, excluded.sent_at),
                completed_at = greatest(request_fact.completed_at, excluded.completed_at),
                updated_at = greatest(request_fact.updated_at, excluded.updated_at)
            """.trimIndent()

        /** A creation only sets the arrival (the earliest wins); a change only counts when it is newer than the row's state. */
        val SAVE_TRIAGE =
            """
            insert into triage_fact (firm_id, item_id, opened_at, state, assignee_id, client_id, state_at)
            values (:firm, :item, cast(:opened as timestamptz), :state, cast(:assignee as text), cast(:client as uuid), :at)
            on conflict (firm_id, item_id) do update set
                opened_at = least(triage_fact.opened_at, excluded.opened_at),
                state = case when excluded.opened_at is null and triage_fact.state_at <= excluded.state_at
                             then excluded.state else triage_fact.state end,
                assignee_id = case when excluded.opened_at is null and triage_fact.state_at <= excluded.state_at
                                   then excluded.assignee_id else triage_fact.assignee_id end,
                client_id = case when excluded.opened_at is null and triage_fact.state_at <= excluded.state_at
                                 then coalesce(excluded.client_id, triage_fact.client_id) else triage_fact.client_id end,
                state_at = case when excluded.opened_at is null then greatest(triage_fact.state_at, excluded.state_at)
                                else triage_fact.state_at end
            """.trimIndent()

        val SAVE_FEEDBACK =
            """
            insert into feedback_fact (firm_id, feedback_id, client_id, member_id, kind, score, rated_at)
            values (:firm, :feedback, :client, cast(:member as text), :kind, :score, :at)
            on conflict (firm_id, feedback_id) do update set
                score = excluded.score, rated_at = excluded.rated_at
            where feedback_fact.rated_at <= excluded.rated_at
            """.trimIndent()

        val SAVE_MESSAGE =
            """
            insert into message_fact (firm_id, message_id, thread_id, client_id, direction, member_id, at)
            values (:firm, :message, :thread, cast(:client as uuid), :direction, cast(:member as text), :at)
            on conflict (firm_id, message_id) do nothing
            """.trimIndent()

        val SAVE_ITEM =
            """
            insert into today_item (firm_id, kind, ref_id, client_id, member_id, state, due, updated_at)
            values (:firm, :kind, :ref, cast(:client as uuid), cast(:member as text), :state, cast(:due as date), :at)
            on conflict (firm_id, kind, ref_id) do update set
                client_id = case when today_item.updated_at <= excluded.updated_at
                      then coalesce(excluded.client_id, today_item.client_id) else coalesce(today_item.client_id, excluded.client_id) end,
                member_id = case when today_item.updated_at <= excluded.updated_at
                      then coalesce(excluded.member_id, today_item.member_id) else coalesce(today_item.member_id, excluded.member_id) end,
                state = case when today_item.updated_at <= excluded.updated_at then excluded.state else today_item.state end,
                due = case when today_item.updated_at <= excluded.updated_at then coalesce(excluded.due, today_item.due)
                      else today_item.due end,
                updated_at = greatest(today_item.updated_at, excluded.updated_at)
            """.trimIndent()
    }
}
