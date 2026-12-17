package bg.taxfiller.identity

import io.kotest.matchers.shouldBe
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.util.UUID

/**
 * AC02: V19 makes accountant exactly the accounts with a verified profile and the ACCOUNTANT role (deleted ones aside);
 * everyone else is personal. Runs the real migrations on a schema of its own, stopping at V18 to put the old rows in.
 */
class AccountTierBackfillTest {
    private data class Account(
        val id: UUID,
        val status: String,
        val role: String,
        val profile: String?,
    )

    @Test
    fun `verified accountants become accountant, everyone else personal`() {
        val (schema, url) = TestDatabase.extraSchema()
        flyway(schema, url, "18").migrate()
        val jdbc = JdbcClient.create(DriverManagerDataSource(url, TestDatabase.USER, TestDatabase.PASSWORD))
        val verified = Account(UUID.randomUUID(), "active", "ACCOUNTANT", "verified")
        val accounts =
            listOf(
                verified,
                Account(UUID.randomUUID(), "active", "TAX_USER", "pending"),
                Account(UUID.randomUUID(), "active", "TAX_USER", "suspended"),
                Account(UUID.randomUUID(), "active", "TAX_USER", null),
                Account(UUID.randomUUID(), "deleted", "ACCOUNTANT", "verified"),
            )
        accounts.forEach { insert(jdbc, it) }
        flyway(schema, url, "latest").migrate()
        val accountants =
            jdbc
                .sql("select id from app_user where tier = 'accountant'")
                .query(UUID::class.java)
                .list()
        accountants shouldBe listOf(verified.id)
        jdbc.sql("select count(*) from app_user where tier = 'personal'").query(Long::class.java).single() shouldBe 4L
    }

    private fun insert(
        jdbc: JdbcClient,
        account: Account,
    ) {
        jdbc
            .sql("insert into app_user (id, email, password_hash, status) values (?, ?, '!', ?)")
            .params(account.id, "tier-${account.id}@example.test", account.status)
            .update()
        jdbc.sql("insert into role_assignment (user_id, role) values (?, ?)").params(account.id, account.role).update()
        if (account.profile == null) return
        jdbc
            .sql(
                "insert into accountant_profile (user_id, display_name, status, submitted_at, updated_at) " +
                    "values (?, 'Test accountant', ?, now(), now())",
            ).params(account.id, account.profile)
            .update()
    }

    private fun flyway(
        schema: String,
        url: String,
        target: String,
    ): Flyway =
        Flyway
            .configure()
            .dataSource(url, TestDatabase.USER, TestDatabase.PASSWORD)
            .schemas(schema)
            .defaultSchema(schema)
            .target(target)
            .load()
}
