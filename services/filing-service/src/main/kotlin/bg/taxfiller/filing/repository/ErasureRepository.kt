package bg.taxfiller.filing.repository

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Erases a taxpayer's cases and remembers that it did. */
@Repository
class ErasureRepository(
    private val jdbc: JdbcClient,
) {
    /** True the first time the erasure of [userId] is recorded. */
    fun markErased(
        userId: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("insert into erased_user (user_id, erased_at) values (?, ?) on conflict do nothing")
            .params(userId, Timestamp.from(at))
            .update() == 1

    /**
     * Deletes every case of the taxpayer; answers, proposals, items, details and computations go with them (cascade).
     * The account's health_data consent decision (V13) goes too.
     */
    fun deleteCasesOf(userId: UUID): Int {
        jdbc.sql("delete from health_consent where taxpayer_id = ?").param(userId).update()
        jdbc
            .sql("delete from reminder_log where subject = ? or subject in (select id from tax_case where taxpayer_id = ?)")
            .params(userId, userId)
            .update()
        return jdbc.sql("delete from tax_case where taxpayer_id = ?").param(userId).update()
    }
}
