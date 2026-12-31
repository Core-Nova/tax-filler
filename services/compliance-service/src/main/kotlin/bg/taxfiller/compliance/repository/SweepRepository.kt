package bg.taxfiller.compliance.repository

import bg.taxfiller.compliance.entity.SweptFile
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * What the two sweeps find across firms (no firm bound). Each names itself for the transaction (`app.review_sweep`,
 * `app.retention_sweep`), which opens a read-only row-level security policy on the files it looks for; the sweep then
 * binds each file's firm and works on it as usual.
 */
interface SweepReader {
    /**
     * Approved files whose review date is on or before [today], or on or before [horizon] with no reminder sent for that
     * date yet; at most [limit], earliest review first.
     */
    fun dueForReview(
        today: LocalDate,
        horizon: LocalDate,
        limit: Int,
    ): List<SweptFile>

    /** Files whose `keepUntil` lies before [today] (the period of a former client is over) and nobody holds; at most [limit]. */
    fun pastRetention(
        today: LocalDate,
        limit: Int,
    ): List<SweptFile>
}

/** The re-review reminders sent, one per file and review date (`aml_review_reminder`). */
interface ReminderStore {
    fun sent(
        firmId: UUID,
        fileId: UUID,
        nextReview: LocalDate,
    ): Boolean

    fun add(
        firmId: UUID,
        fileId: UUID,
        nextReview: LocalDate,
        at: Instant,
    )

    /** Every reminder and identity document alert of a file (the file is being deleted). */
    fun deleteFor(
        firmId: UUID,
        fileId: UUID,
    )
}

/** Account ids among [subs] that identity reported deactivated in [firmId] (`member_status`). */
fun interface InactiveMembers {
    fun among(
        firmId: UUID,
        subs: Collection<String>,
    ): Set<String>
}

/** Erases the history lines of a record that is deleted for good (a file past its retention period). */
fun interface HistoryEraser {
    fun erase(
        firmId: UUID,
        recordType: String,
        recordId: UUID,
    )
}

class JdbcSweepRepository(
    private val jdbc: JdbcClient,
) : SweepReader,
    ReminderStore,
    InactiveMembers,
    HistoryEraser {
    override fun dueForReview(
        today: LocalDate,
        horizon: LocalDate,
        limit: Int,
    ): List<SweptFile> {
        sweepAs(REVIEW_SWEEP)
        return jdbc
            .sql(
                "select f.firm_id, f.id from aml_file f where f.status = 'approved' and (f.data ->> 'nextReview') is not null " +
                    "and $FIRM_IS_THERE " +
                    "and (f.data ->> 'nextReview' <= :today or (f.data ->> 'nextReview' <= :horizon and not exists (" +
                    "select 1 from aml_review_reminder r where r.firm_id = f.firm_id and r.aml_file_id = f.id " +
                    "and r.next_review = cast(f.data ->> 'nextReview' as date)))) " +
                    "order by f.data ->> 'nextReview', f.id limit :limit",
            ).param("today", today.toString())
            .param("horizon", horizon.toString())
            .param("limit", limit)
            .query { rs, _ -> SweptFile(rs.getObject("firm_id", UUID::class.java), rs.getObject("id", UUID::class.java)) }
            .list()
    }

    override fun pastRetention(
        today: LocalDate,
        limit: Int,
    ): List<SweptFile> {
        sweepAs(RETENTION_SWEEP)
        return jdbc
            .sql(
                "select f.firm_id, f.id from aml_file f where (f.data ->> 'keepUntil') is not null and f.data ->> 'keepUntil' < :today " +
                    "and (f.data -> 'hold') is null " +
                    "order by f.data ->> 'keepUntil', f.id limit :limit",
            ).param("today", today.toString())
            .param("limit", limit)
            .query { rs, _ -> SweptFile(rs.getObject("firm_id", UUID::class.java), rs.getObject("id", UUID::class.java)) }
            .list()
    }

    override fun sent(
        firmId: UUID,
        fileId: UUID,
        nextReview: LocalDate,
    ): Boolean =
        jdbc
            .sql("select count(*) from aml_review_reminder where firm_id = ? and aml_file_id = ? and next_review = ?")
            .params(firmId, fileId, Date.valueOf(nextReview))
            .query(Int::class.java)
            .single() > 0

    override fun add(
        firmId: UUID,
        fileId: UUID,
        nextReview: LocalDate,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into aml_review_reminder (firm_id, aml_file_id, next_review, sent_at) values (?, ?, ?, ?) " +
                    "on conflict do nothing",
            ).params(firmId, fileId, Date.valueOf(nextReview), Timestamp.from(at))
            .update()
    }

    override fun deleteFor(
        firmId: UUID,
        fileId: UUID,
    ) {
        jdbc.sql("delete from aml_review_reminder where firm_id = ? and aml_file_id = ?").params(firmId, fileId).update()
        jdbc.sql("delete from aml_id_alert where firm_id = ? and aml_file_id = ?").params(firmId, fileId).update()
    }

    override fun among(
        firmId: UUID,
        subs: Collection<String>,
    ): Set<String> {
        if (subs.isEmpty()) return emptySet()
        return jdbc
            .sql("select member_sub from member_status where firm_id = :firm and not active and member_sub in (:subs)")
            .param("firm", firmId)
            .param("subs", subs.toList())
            .query(String::class.java)
            .list()
            .toSet()
    }

    override fun erase(
        firmId: UUID,
        recordType: String,
        recordId: UUID,
    ) {
        jdbc
            .sql("delete from record_activity where firm_id = ? and record_type = ? and record_id = ?")
            .params(firmId, recordType, recordId)
            .update()
    }

    /** Names the sweep for this transaction only (`set_config(..., true)`); it must run inside one. */
    private fun sweepAs(setting: String) {
        jdbc
            .sql("select set_config(?, 'on', true)")
            .param(setting)
            .query(String::class.java)
            .single()
    }

    private companion object {
        const val REVIEW_SWEEP = "app.review_sweep"
        const val RETENTION_SWEEP = "app.retention_sweep"
    }
}
