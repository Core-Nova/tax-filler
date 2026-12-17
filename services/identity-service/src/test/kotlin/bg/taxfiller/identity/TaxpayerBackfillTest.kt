package bg.taxfiller.identity

import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.util.UUID

/**
 * AC01: V21 gives every account that is not deleted its own taxpayer, with the account's id. Runs the real migrations on a
 * schema of its own, stopping at V20 to put the old rows in.
 */
class TaxpayerBackfillTest {
    @Test
    fun `every live account gets its own taxpayer with its own id`() {
        val (schema, url) = TestDatabase.extraSchema()
        flyway(schema, url, "20").migrate()
        val jdbc = JdbcClient.create(DriverManagerDataSource(url, TestDatabase.USER, TestDatabase.PASSWORD))
        val personal = account(jdbc, "active", "personal")
        val accountant = account(jdbc, "active", "accountant")
        val locked = account(jdbc, "locked", "personal")
        account(jdbc, "deleted", "personal")
        flyway(schema, url, "latest").migrate()
        jdbc
            .sql("select id from taxpayer where kind = 'self' and owner_user_id = id and workspace_id is null")
            .query(UUID::class.java)
            .list() shouldContainExactlyInAnyOrder listOf(personal, accountant, locked)
    }

    private fun account(
        jdbc: JdbcClient,
        status: String,
        tier: String,
    ): UUID {
        val id = UUID.randomUUID()
        jdbc
            .sql("insert into app_user (id, email, password_hash, status, tier) values (?, ?, '!', ?, ?)")
            .params(id, "tp-$id@example.test", status, tier)
            .update()
        return id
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
