package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.ConsentEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.util.UUID

/** Reads the consents an account has given. */
@Repository
class ConsentRepository(
    private val jdbc: JdbcClient,
) {
    fun consentsOf(userId: UUID): List<ConsentEntity> =
        jdbc
            .sql("select kind, version, given_at from consent where user_id = ? order by given_at, kind")
            .param(userId)
            .query { rs, _ -> ConsentEntity(rs.getString("kind"), rs.getString("version"), rs.getTimestamp("given_at").toInstant()) }
            .list()
}
