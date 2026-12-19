package bg.taxfiller.admin.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Remembers which accounts were erased, so the confirmation to identity-service is written once per person. */
interface ErasedUsers {
    /** True the first time for [userId], false when it was marked before. */
    fun markErased(
        userId: UUID,
        at: Instant,
    ): Boolean
}

class JdbcErasedUsers(
    private val jdbc: JdbcClient,
) : ErasedUsers {
    override fun markErased(
        userId: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("insert into erased_user (user_id, erased_at) values (?, ?) on conflict do nothing")
            .params(userId, Timestamp.from(at))
            .update() == 1
}
