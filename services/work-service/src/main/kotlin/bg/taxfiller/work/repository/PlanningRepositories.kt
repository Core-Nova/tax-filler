package bg.taxfiller.work.repository

import bg.taxfiller.work.entity.AutomationRunRow
import bg.taxfiller.work.entity.DueRun
import bg.taxfiller.work.entity.JobSubject
import bg.taxfiller.work.entity.MemberAbsenceRow
import bg.taxfiller.work.entity.RecordRow
import bg.taxfiller.work.repository.JdbcRecordRepository.Companion.COLUMNS
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** The weekly timesheets by member and ISO week (`timesheet`; one per member and week). */
interface TimesheetStore {
    fun find(
        firmId: UUID,
        memberId: String,
        week: String,
        forUpdate: Boolean,
    ): RecordRow?

    /** Inserts [row] unless the member's week exists already (a concurrent first read); true when it was inserted. */
    fun insertIfAbsent(row: RecordRow): Boolean
}

/** What capacity, time totals and deadline generation read across records. */
interface PlanningReader {
    /** The time entries of [memberId] in ISO [week], oldest date first. */
    fun entriesOfWeek(
        firmId: UUID,
        memberId: String,
        week: String,
    ): List<RecordRow>

    /** Minutes logged on [jobId]. */
    fun minutesOfJob(
        firmId: UUID,
        jobId: UUID,
    ): Long

    /** Jobs not filed or invoiced with a `due` date from [from] to [to] (inclusive). */
    fun openJobsDue(
        firmId: UUID,
        from: LocalDate,
        to: LocalDate,
    ): List<RecordRow>

    /** Each company or person the firm has jobs for, with its client group and the services of those jobs. */
    fun jobSubjects(firmId: UUID): List<JobSubject>
}

/** Members as identity announces them: memberships, active members and absences (identity's member events). */
interface MemberCalendar {
    fun membershipJoined(
        firmId: UUID,
        membershipId: UUID,
        accountSub: String,
    )

    fun absenceSet(absence: MemberAbsenceRow)

    /** Account ids of the firm's active members (`member_status`). */
    fun activeMembers(firmId: UUID): List<String>

    /** Absences overlapping [from]..[to], with the account id of the membership (null while it is not known yet). */
    fun absences(
        firmId: UUID,
        from: LocalDate,
        to: LocalDate,
    ): List<Pair<String?, MemberAbsenceRow>>
}

/** Automation rules by trigger, and their runs. */
interface AutomationStore {
    /** Rules that are on and wait for [event]. */
    fun enabledFor(
        firmId: UUID,
        event: String,
    ): List<RecordRow>

    fun addRun(run: AutomationRunRow)

    /** Runs due at [now] in every firm (the sweep: no firm bound), at most [limit]. */
    fun dueRuns(
        now: Instant,
        limit: Int,
    ): List<DueRun>

    fun findRunForUpdate(
        firmId: UUID,
        runId: UUID,
    ): AutomationRunRow?

    fun finish(
        firmId: UUID,
        runId: UUID,
        at: Instant,
        outcome: String,
    )
}

class JdbcTimesheetStore(
    private val jdbc: JdbcClient,
) : TimesheetStore {
    override fun find(
        firmId: UUID,
        memberId: String,
        week: String,
        forUpdate: Boolean,
    ): RecordRow? =
        jdbc
            .sql(
                "select $COLUMNS from timesheet t where t.firm_id = ? and t.data ->> 'memberId' = ? and t.data ->> 'week' = ?" +
                    if (forUpdate) " for update" else "",
            ).params(firmId, memberId, week)
            .query { rs, _ -> JdbcRecordRepository.readRow(rs) }
            .optional()
            .orElse(null)

    override fun insertIfAbsent(row: RecordRow): Boolean =
        jdbc
            .sql(
                "insert into timesheet (id, firm_id, client_id, version, status, data, created_at, updated_at) " +
                    "values (?, ?, null, ?, ?, cast(? as jsonb), ?, ?) on conflict do nothing",
            ).params(
                row.id,
                row.firmId,
                row.version,
                row.status,
                row.data,
                Timestamp.from(row.createdAt),
                Timestamp.from(row.updatedAt),
            ).update() > 0
}

class JdbcPlanningReader(
    private val jdbc: JdbcClient,
) : PlanningReader {
    override fun entriesOfWeek(
        firmId: UUID,
        memberId: String,
        week: String,
    ): List<RecordRow> =
        jdbc
            .sql(
                "select $COLUMNS from time_entry t where t.firm_id = ? and t.data ->> 'memberId' = ? and t.data ->> 'week' = ? " +
                    "order by t.data ->> 'date', t.created_at, t.id",
            ).params(firmId, memberId, week)
            .query { rs, _ -> JdbcRecordRepository.readRow(rs) }
            .list()

    override fun minutesOfJob(
        firmId: UUID,
        jobId: UUID,
    ): Long =
        jdbc
            .sql("select coalesce(sum((t.data ->> 'minutes')::bigint), 0) from time_entry t where t.firm_id = ? and t.data ->> 'jobId' = ?")
            .params(firmId, jobId.toString())
            .query(Long::class.java)
            .single()

    override fun openJobsDue(
        firmId: UUID,
        from: LocalDate,
        to: LocalDate,
    ): List<RecordRow> =
        jdbc
            .sql(
                "select $COLUMNS from job t where t.firm_id = ? and t.status not in ('filed', 'invoiced') " +
                    "and t.data ->> 'due' >= ? and t.data ->> 'due' <= ? order by t.data ->> 'due', t.id",
            ).params(firmId, from.toString(), to.toString())
            .query { rs, _ -> JdbcRecordRepository.readRow(rs) }
            .list()

    override fun jobSubjects(firmId: UUID): List<JobSubject> =
        jdbc
            .sql(
                "select t.data ->> 'entityId' as entity_id, t.client_id, array_agg(distinct t.data ->> 'serviceKey') as services " +
                    "from job t where t.firm_id = ? and jsonb_exists(t.data, 'entityId') group by t.data ->> 'entityId', t.client_id " +
                    "order by 1, 2",
            ).params(firmId)
            .query { rs, _ ->
                @Suppress("UNCHECKED_CAST")
                val services = (rs.getArray("services").array as Array<String?>).filterNotNull().toSet()
                JobSubject(UUID.fromString(rs.getString("entity_id")), rs.getObject("client_id", UUID::class.java), services)
            }.list()
}

class JdbcMemberCalendar(
    private val jdbc: JdbcClient,
) : MemberCalendar {
    override fun membershipJoined(
        firmId: UUID,
        membershipId: UUID,
        accountSub: String,
    ) {
        jdbc
            .sql(
                "insert into member_directory (firm_id, membership_id, account_sub) values (?, ?, ?) " +
                    "on conflict (firm_id, membership_id) do update set account_sub = excluded.account_sub",
            ).params(firmId, membershipId, accountSub)
            .update()
    }

    override fun absenceSet(absence: MemberAbsenceRow) {
        jdbc
            .sql(
                "insert into member_absence (firm_id, absence_id, membership_id, from_date, to_date, cover_membership_id) " +
                    "values (?, ?, ?, ?, ?, ?) on conflict (firm_id, absence_id) do update set membership_id = excluded.membership_id, " +
                    "from_date = excluded.from_date, to_date = excluded.to_date, cover_membership_id = excluded.cover_membership_id",
            ).params(
                absence.firmId,
                absence.absenceId,
                absence.membershipId,
                Date.valueOf(absence.fromDate),
                Date.valueOf(absence.toDate),
                absence.coverMembershipId,
            ).update()
    }

    override fun activeMembers(firmId: UUID): List<String> =
        jdbc
            .sql("select member_sub from member_status where firm_id = ? and active order by 1")
            .params(firmId)
            .query(String::class.java)
            .list()

    override fun absences(
        firmId: UUID,
        from: LocalDate,
        to: LocalDate,
    ): List<Pair<String?, MemberAbsenceRow>> =
        jdbc
            .sql(
                "select d.account_sub, a.absence_id, a.membership_id, a.from_date, a.to_date, a.cover_membership_id " +
                    "from member_absence a left join member_directory d on d.firm_id = a.firm_id and d.membership_id = a.membership_id " +
                    "where a.firm_id = ? and a.from_date <= ? and a.to_date >= ? order by a.from_date, a.absence_id",
            ).params(firmId, Date.valueOf(to), Date.valueOf(from))
            .query { rs, _ ->
                rs.getString("account_sub") to
                    MemberAbsenceRow(
                        firmId,
                        rs.getObject("absence_id", UUID::class.java),
                        rs.getObject("membership_id", UUID::class.java),
                        rs.getDate("from_date").toLocalDate(),
                        rs.getDate("to_date").toLocalDate(),
                        rs.getObject("cover_membership_id", UUID::class.java),
                    )
            }.list()
}

class JdbcAutomationStore(
    private val jdbc: JdbcClient,
) : AutomationStore {
    override fun enabledFor(
        firmId: UUID,
        event: String,
    ): List<RecordRow> =
        jdbc
            .sql(
                "select $COLUMNS from automation t where t.firm_id = ? and t.status = 'on' and t.data -> 'trigger' ->> 'event' = ? " +
                    "order by t.created_at, t.id",
            ).params(firmId, event)
            .query { rs, _ -> JdbcRecordRepository.readRow(rs) }
            .list()

    override fun addRun(run: AutomationRunRow) {
        jdbc
            .sql(
                "insert into automation_run (id, firm_id, automation_id, event_key, facts, due_at, fired_at, outcome) " +
                    "values (?, ?, ?, ?, cast(? as jsonb), ?, ?, ?)",
            ).params(
                run.id,
                run.firmId,
                run.automationId,
                run.eventKey,
                run.facts,
                Timestamp.from(run.dueAt),
                run.firedAt?.let(Timestamp::from),
                run.outcome,
            ).update()
    }

    override fun dueRuns(
        now: Instant,
        limit: Int,
    ): List<DueRun> {
        jdbc
            .sql("select set_config('app.automation_sweep', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select firm_id, id from automation_run where fired_at is null and due_at <= ? order by due_at, id limit ?")
            .params(Timestamp.from(now), limit)
            .query { rs, _ -> DueRun(rs.getObject("firm_id", UUID::class.java), rs.getObject("id", UUID::class.java)) }
            .list()
    }

    override fun findRunForUpdate(
        firmId: UUID,
        runId: UUID,
    ): AutomationRunRow? =
        jdbc
            .sql(
                "select id, firm_id, automation_id, event_key, facts::text as facts, due_at, fired_at, outcome from automation_run " +
                    "where firm_id = ? and id = ? for update",
            ).params(firmId, runId)
            .query { rs, _ ->
                AutomationRunRow(
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getObject("automation_id", UUID::class.java),
                    rs.getString("event_key"),
                    rs.getString("facts"),
                    rs.getTimestamp("due_at").toInstant(),
                    rs.getTimestamp("fired_at")?.toInstant(),
                    rs.getString("outcome"),
                )
            }.optional()
            .orElse(null)

    override fun finish(
        firmId: UUID,
        runId: UUID,
        at: Instant,
        outcome: String,
    ) {
        jdbc
            .sql("update automation_run set fired_at = ?, outcome = ? where firm_id = ? and id = ?")
            .params(Timestamp.from(at), outcome, firmId, runId)
            .update()
    }
}
