package bg.taxfiller.identity

import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.post
import java.util.UUID

/** Shared set-up of the identity integration tests: real PostgreSQL schema, a hand-moved clock, a capturing notifier. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestBeans::class)
abstract class IdentityTestBase {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        const val PASSWORD = "correct horse battery"
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var notifier: CapturingNotifier

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var props: IdentityProperties

    @Autowired lateinit var clock: MutableClock

    protected fun newEmail() = "test-${UUID.randomUUID().toString().take(8)}@example.test"

    /** Registers and verifies an account through the public endpoints, then gives it [roles] on top of TAX_USER. */
    protected fun createUser(vararg roles: Role): Pair<UUID, String> {
        val email = newEmail()
        mvc
            .post("/users") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD))
            }
        mvc.post("/users/verify") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("token" to notifier.tokenFor(email)))
        }
        val id = userId(email)
        roles.forEach {
            jdbc
                .sql(
                    "insert into role_assignment (user_id, role) values (?, ?) on conflict do nothing",
                ).params(id, it.name)
                .update()
        }
        return id to email
    }

    protected fun userId(email: String): UUID =
        jdbc
            .sql("select id from app_user where email = ?")
            .param(email)
            .query(UUID::class.java)
            .single()
}
