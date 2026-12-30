package bg.taxfiller.submission.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Removes the preparations of a deleted account; [CaseErasureRepository] those of one return. Nothing else may remove any. */
interface ErasureRepository {
    /** True the first time the erasure of [userId] is recorded. */
    fun markErased(
        userId: UUID,
        at: Instant,
    ): Boolean

    /** Deletes every preparation of the taxpayer. Must run inside a transaction (the permission is transaction-local). */
    fun deletePreparationsOf(userId: UUID): Int
}

class JdbcErasureRepository(
    private val jdbc: JdbcClient,
) : ErasureRepository {
    override fun markErased(
        userId: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("insert into erased_user (user_id, erased_at) values (?, ?) on conflict do nothing")
            .params(userId, Timestamp.from(at))
            .update() == 1

    override fun deletePreparationsOf(userId: UUID): Int {
        // lifts the immutability trigger for deletes, until this transaction ends
        jdbc.sql("select set_config('submission.erase', 'on', true)").query(String::class.java).single()
        return jdbc.sql("delete from preparation where taxpayer_sub = ?").param(userId).update()
    }
}
