package bg.taxfiller.submission.repository

import bg.taxfiller.submission.model.CaseErasure
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Deletes the prepared copies of one return and remembers from which version copies may be stored again. */
interface CaseErasureRepository {
    /**
     * Makes storing a copy of [caseId] and erasing its copies wait for each other until the transaction ends. Without it
     * a copy stored while the erasure runs could be missed by both.
     */
    fun lock(caseId: UUID)

    /** True when a copy of this version may not be stored: the version was erased, or the whole case. */
    fun isErased(
        caseId: UUID,
        caseVersion: Int,
    ): Boolean

    /** Remembers [erasure]; a later version already remembered stays. */
    fun markErased(
        erasure: CaseErasure,
        at: Instant,
    )

    /** Deletes the copies [erasure] names. Must run inside a transaction (the permission is transaction-local). */
    fun deletePreparations(erasure: CaseErasure): Int
}

class JdbcCaseErasureRepository(
    private val jdbc: JdbcClient,
) : CaseErasureRepository {
    override fun lock(caseId: UUID) {
        jdbc
            .sql("select pg_advisory_xact_lock(hashtextextended(?, 0))::text")
            .param(caseId.toString())
            .query(String::class.java)
            .list()
    }

    override fun isErased(
        caseId: UUID,
        caseVersion: Int,
    ): Boolean =
        jdbc
            .sql("select exists (select 1 from erased_case where case_id = ? and before_version > ?)")
            .params(caseId, caseVersion)
            .query(Boolean::class.java)
            .single()

    override fun markErased(
        erasure: CaseErasure,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into erased_case (case_id, before_version, erased_at) values (?, ?, ?)
                on conflict (case_id) do update
                   set before_version = greatest(erased_case.before_version, excluded.before_version), erased_at = excluded.erased_at
                """.trimIndent(),
            ).params(erasure.caseId, erasure.beforeVersion, Timestamp.from(at))
            .update()
    }

    override fun deletePreparations(erasure: CaseErasure): Int {
        // lifts the immutability trigger for deletes, until this transaction ends
        jdbc.sql("select set_config('submission.erase', 'on', true)").query(String::class.java).single()
        return jdbc
            .sql("delete from preparation where case_id = ? and case_version < ? and (?::uuid is null or taxpayer_sub = ?::uuid)")
            .params(erasure.caseId, erasure.beforeVersion, erasure.taxpayerId, erasure.taxpayerId)
            .update()
    }
}
