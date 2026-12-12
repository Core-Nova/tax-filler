package bg.taxfiller.notification.repository

import bg.taxfiller.notification.model.EmailCategory
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** The categories of e-mail an account switched on or off; a category without a row is on. */
interface EmailPreferenceRepository {
    /** The categories the account switched off. */
    fun disabled(accountId: UUID): Set<EmailCategory>

    fun save(
        accountId: UUID,
        category: EmailCategory,
        enabled: Boolean,
        at: Instant,
    )
}

class JdbcEmailPreferenceRepository(
    private val jdbc: JdbcClient,
) : EmailPreferenceRepository {
    override fun disabled(accountId: UUID): Set<EmailCategory> =
        jdbc
            .sql("select category from email_preference where account_id = ? and not enabled")
            .param(accountId)
            .query(String::class.java)
            .list()
            .mapNotNull { EmailCategory.fromCode(it) }
            .toSet()

    override fun save(
        accountId: UUID,
        category: EmailCategory,
        enabled: Boolean,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into email_preference (account_id, category, enabled, updated_at) values (?, ?, ?, ?)
                on conflict (account_id, category) do update set enabled = excluded.enabled, updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(accountId, category.code, enabled, OffsetDateTime.ofInstant(at, ZoneOffset.UTC))
            .update()
    }
}
