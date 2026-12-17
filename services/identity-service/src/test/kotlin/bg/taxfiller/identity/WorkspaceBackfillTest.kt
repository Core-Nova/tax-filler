package bg.taxfiller.identity

import io.kotest.matchers.shouldBe
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DriverManagerDataSource
import java.util.UUID

/**
 * AC03: V20 gives every firm its workspace (same id) and every accountant-tier account (not deleted) its own workspace
 * with itself as the owner. Runs the real migrations on a schema of its own, stopping at V19 to put the old rows in.
 */
class WorkspaceBackfillTest {
    @Test
    fun `firms map to firm workspaces and accountants get their own`() {
        val (schema, url) = TestDatabase.extraSchema()
        flyway(schema, url, "19").migrate()
        val jdbc = JdbcClient.create(DriverManagerDataSource(url, TestDatabase.USER, TestDatabase.PASSWORD))
        val accountant = account(jdbc, "active", "accountant")
        account(jdbc, "active", "personal")
        account(jdbc, "deleted", "accountant")
        val firm = UUID.randomUUID()
        jdbc
            .sql("insert into firm (id, name, created_by, created_at, updated_at) values (?, 'Sample firm', ?, now(), now())")
            .params(firm, accountant)
            .update()
        flyway(schema, url, "latest").migrate()
        jdbc
            .sql("select id from workspace where kind = 'firm' and firm_id = id")
            .query(UUID::class.java)
            .list() shouldBe listOf(firm)
        jdbc
            .sql(
                "select m.user_id from workspace_member m join workspace w on w.id = m.workspace_id " +
                    "where w.kind = 'solo' and m.role = 'owner'",
            ).query(UUID::class.java)
            .list() shouldBe listOf(accountant)
        jdbc.sql("select count(*) from workspace where kind = 'solo'").query(Long::class.java).single() shouldBe 1L
    }

    private fun account(
        jdbc: JdbcClient,
        status: String,
        tier: String,
    ): UUID {
        val id = UUID.randomUUID()
        jdbc
            .sql("insert into app_user (id, email, password_hash, status, tier) values (?, ?, '!', ?, ?)")
            .params(id, "ws-$id@example.test", status, tier)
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
