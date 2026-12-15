package bg.taxfiller.identity

import io.kotest.matchers.shouldBe
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.util.UUID

/**
 * N01: V16 gives everyone who already held ACCOUNTANT a verified profile (reason `migrated`, no staff member), and
 * nobody else. Runs the real migrations on a schema of its own, stopping at V15 to put the old rows in.
 */
class AccountantBackfillTest {
    @Test
    fun `existing accountants get a verified profile, other accounts none`() {
        val (schema, url) = TestDatabase.extraSchema()
        flyway(schema, url, "15").migrate()
        val accountant = UUID.randomUUID()
        val plain = UUID.randomUUID()
        val deleted = UUID.randomUUID()
        val jdbc = JdbcClient.create(DriverManagerDataSource(url, TestDatabase.USER, TestDatabase.PASSWORD))
        listOf(Triple(accountant, "active", "ACCOUNTANT"), Triple(plain, "active", "TAX_USER"), Triple(deleted, "deleted", "ACCOUNTANT"))
            .forEach { (id, status, role) ->
                jdbc
                    .sql("insert into app_user (id, email, password_hash, status) values (?, ?, '!', ?)")
                    .params(id, "backfill-$id@example.test", status)
                    .update()
                jdbc.sql("insert into role_assignment (user_id, role) values (?, ?)").params(id, role).update()
            }
        flyway(schema, url, "latest").migrate()
        val rows =
            jdbc
                .sql("select user_id, status, decision_reason, decided_by, decided_at from accountant_profile")
                .query { rs, _ ->
                    listOf(rs.getObject(1), rs.getString(2), rs.getString(3), rs.getObject(4), rs.getTimestamp(5) != null)
                }.list()
        rows shouldBe listOf(listOf(accountant, "verified", "migrated", null, true))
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
