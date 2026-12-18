package bg.taxfiller.work.repository

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.work.entity.RecordRow
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.sql.Timestamp
import java.time.LocalDate
import java.util.UUID

/** An absence that ended, as the hand-back summary needs it: its dates and who covered (account ids). */
data class EndedAbsence(
    val from: LocalDate,
    val to: LocalDate,
    val coverSub: String?,
)

/** What the absence cover (AF05) reads beyond the record tables: the firms with an absence running, its tasks. */
interface AbsenceCoverStore {
    /** The firms that have an absence running on [day] (the sweep: no firm bound). */
    fun firmsAway(day: LocalDate): List<UUID>

    /** Who is away on [day] in the firm (account id and the last day away), the firm bound. */
    fun awayOn(
        firmId: UUID,
        day: LocalDate,
    ): List<Pair<String, LocalDate>>

    /** Open or started tasks of [assignee] due from [from] to [to], not covered before. */
    fun openTasksDue(
        firmId: UUID,
        assignee: String,
        from: LocalDate,
        to: LocalDate,
    ): List<RecordRow>

    /** Tasks the cover took for [member] and changed on or after [since]: id, status. */
    fun coveredTasks(
        firmId: UUID,
        member: String,
        since: LocalDate,
    ): List<Pair<UUID, String>>

    /** The latest absence of [member] that ended on or after [notBefore] and before [day]. */
    fun lastEnded(
        firmId: UUID,
        member: String,
        day: LocalDate,
        notBefore: LocalDate,
    ): EndedAbsence?
}

class JdbcAbsenceCoverStore(
    private val jdbc: JdbcClient,
) : AbsenceCoverStore {
    override fun firmsAway(day: LocalDate): List<UUID> {
        jdbc
            .sql("select set_config('app.absence_sweep', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select distinct firm_id from member_absence where from_date <= ? and to_date >= ? order by 1")
            .params(Date.valueOf(day), Date.valueOf(day))
            .query(UUID::class.java)
            .list()
    }

    override fun awayOn(
        firmId: UUID,
        day: LocalDate,
    ): List<Pair<String, LocalDate>> =
        jdbc
            .sql(
                "select d.account_sub, a.to_date from member_absence a " +
                    "join member_directory d on d.firm_id = a.firm_id and d.membership_id = a.membership_id " +
                    "where a.firm_id = ? and a.from_date <= ? and a.to_date >= ? and a.cover_membership_id is not null order by a.from_date, a.absence_id",
            ).params(firmId, Date.valueOf(day), Date.valueOf(day))
            .query { rs, _ -> rs.getString("account_sub") to rs.getDate("to_date").toLocalDate() }
            .list()

    override fun openTasksDue(
        firmId: UUID,
        assignee: String,
        from: LocalDate,
        to: LocalDate,
    ): List<RecordRow> =
        jdbc
            .sql(
                "select ${JdbcRecordRepository.COLUMNS} from task t where t.firm_id = ? and t.status in ('open', 'in_progress') " +
                    "and t.data ->> 'assigneeId' = ? and t.data ->> 'due' >= ? and t.data ->> 'due' <= ? " +
                    "and t.data ->> 'coveredFor' is null order by t.created_at, t.id",
            ).params(firmId, assignee, from.toString(), to.toString())
            .query { rs, _ -> JdbcRecordRepository.readRow(rs) }
            .list()

    override fun coveredTasks(
        firmId: UUID,
        member: String,
        since: LocalDate,
    ): List<Pair<UUID, String>> =
        jdbc
            .sql(
                "select t.id, t.status from task t where t.firm_id = ? and t.data ->> 'coveredFor' = ? " +
                    "and t.updated_at >= ? order by t.updated_at, t.id",
            ).params(firmId, member, Timestamp.from(since.atStartOfDay(AbsenceCover.FIRM_ZONE).toInstant()))
            .query { rs, _ -> rs.getObject("id", UUID::class.java) to rs.getString("status") }
            .list()

    override fun lastEnded(
        firmId: UUID,
        member: String,
        day: LocalDate,
        notBefore: LocalDate,
    ): EndedAbsence? =
        jdbc
            .sql(
                "select a.from_date, a.to_date, c.account_sub as cover_sub from member_absence a " +
                    "join member_directory m on m.firm_id = a.firm_id and m.membership_id = a.membership_id " +
                    "left join member_directory c on c.firm_id = a.firm_id and c.membership_id = a.cover_membership_id " +
                    "where a.firm_id = ? and m.account_sub = ? and a.to_date < ? and a.to_date >= ? order by a.to_date desc limit 1",
            ).params(firmId, member, Date.valueOf(day), Date.valueOf(notBefore))
            .query { rs, _ ->
                EndedAbsence(rs.getDate("from_date").toLocalDate(), rs.getDate("to_date").toLocalDate(), rs.getString("cover_sub"))
            }.optional()
            .orElse(null)
}
