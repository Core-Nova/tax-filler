package bg.taxfiller.notification

import bg.taxfiller.messaging.Event
import bg.taxfiller.notification.event.UserDeletedListener
import bg.taxfiller.notification.repository.JdbcErasureRepository
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.util.UUID

/**
 * U13: `user.deleted` removes a person's rows from every table that holds a user id, and a table added later with a
 * user id fails this test until the erasure covers it. The tables come from the real schema (Flyway), not a list kept here.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class)
class UserErasureCoverageTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        /** One row for a user in each table the erasure empties; the column `?` is the user id. */
        private val SEEDS =
            mapOf(
                "message_log" to
                    "insert into message_log (message_id, template, locale, recipient_user_id, status, created_at, updated_at) " +
                    "values ('m-' || ?::text, 'welcome', 'bg', ?, 'sent', now(), now())",
                "notification_preference" to "insert into notification_preference (account_id, updated_at) values (?, now())",
                "notification_setting" to
                    "insert into notification_setting (account_id, event_key, channel, enabled, updated_at) " +
                    "values (?, 'conversation.mention', 'push', false, now())",
                "device_token" to
                    "insert into device_token (id, account_id, token_index, token_sealed, key_id, platform, registered_at, last_seen_at) " +
                    "values (gen_random_uuid(), ?, 'idx-' || ?::text, 'sealed', 'k1', 'ios', now(), now())",
                "notification_delivery" to
                    "insert into notification_delivery " +
                    "(id, event_id, firm_id, account_id, event_key, channel, status, due_at, created_at, updated_at) " +
                    "values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), ?, 'conversation.mention', 'in_app', " +
                    "'sent', now(), now(), now())",
                "email_preference" to
                    "insert into email_preference (account_id, category, enabled, updated_at) values (?, 'reminders', false, now())",
                "notification_mute" to
                    "insert into notification_mute (account_id, firm_id, kind, source_id, created_at) " +
                    "values (?, gen_random_uuid(), 'client', gen_random_uuid(), now())",
                "notification_firm_mode" to
                    "insert into notification_firm_mode (account_id, firm_id, urgent_only, updated_at) " +
                    "values (?, gen_random_uuid(), true, now())",
                "notification_digest" to "insert into notification_digest (account_id, hour, updated_at) values (?, 8, now())",
                "text_preference" to "insert into text_preference (account_id, viber_opt_in, updated_at) values (?, true, now())",
                "email_suppression" to
                    "insert into email_suppression (address_hash, reason, user_id, created_at, updated_at) " +
                    "values ('h-' || ?::text, 'complaint', ?, now(), now())",
            )

        /** Tables that hold a user id and are not erased on purpose, with the reason. */
        private val KEPT = mapOf("erased_user" to "the marker that the erasure happened: a user id and a time, nothing else")
    }

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var listener: UserDeletedListener

    @Autowired lateinit var json: ObjectMapper

    private fun userIdColumns(): Set<Pair<String, String>> =
        jdbc
            .sql(
                """
                select table_name, column_name from information_schema.columns
                where table_schema = current_schema() and data_type = 'uuid'
                  and (column_name like '%user%' or column_name like '%account%' or column_name like '%person%'
                       or column_name like '%owner%' or column_name like '%subject%')
                """.trimIndent(),
            ).query { rs, _ -> rs.getString(1) to rs.getString(2) }
            .list()
            .toSet()

    private fun seed(
        table: String,
        user: UUID,
    ) {
        val sql = SEEDS[table] ?: error("no seed row for $table: add it to SEEDS")
        val placeholders = sql.count { it == '?' }
        jdbc.sql(sql).params(List(placeholders) { user }).update()
    }

    private fun rows(
        table: String,
        column: String,
        user: UUID,
    ): Int =
        jdbc
            .sql("select count(*) from $table where $column = ?")
            .param(user)
            .query(Int::class.java)
            .single()

    @Test
    fun `every table with a user id is erased or kept on purpose`() {
        val covered = JdbcErasureRepository.ERASED_TABLES.map { it.table to it.column }.toSet()
        val inSchema = userIdColumns().filterNot { it.first in KEPT }.toSet()
        inSchema shouldBe covered
    }

    @Test
    fun `user_deleted removes the person's rows from every one of them and leaves another person's`() {
        val gone = UUID.randomUUID()
        val kept = UUID.randomUUID()
        val tables = JdbcErasureRepository.ERASED_TABLES
        tables.forEach {
            seed(it.table, gone)
            seed(it.table, kept)
        }
        tables.forEach { rows(it.table, it.column, gone) shouldBe 1 }

        listener.onEvent(Event("user.deleted", json.writeValueAsBytes(mapOf("userId" to gone.toString())), UUID.randomUUID().toString(), 1))

        tables.forEach {
            rows(it.table, it.column, gone) shouldBe 0
            rows(it.table, it.column, kept) shouldBe 1
        }
        rows("erased_user", "user_id", gone) shouldBe 1
    }
}
