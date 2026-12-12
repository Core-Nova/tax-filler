package bg.taxfiller.identity.repository

import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.util.UUID

/** Where one account can be reached. Reads nothing else about it. */
@Repository
class ContactPointRepository(
    private val jdbc: JdbcClient,
) {
    /** The verified address of an active account; null for every other case, without saying which. */
    fun verifiedEmail(accountId: UUID): String? =
        jdbc
            .sql("select email from app_user where id = ? and status = 'active' and email_verified")
            .param(accountId)
            .query(String::class.java)
            .optional()
            .orElse(null)
}
