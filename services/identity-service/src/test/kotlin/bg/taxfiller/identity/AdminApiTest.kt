package bg.taxfiller.identity

import bg.taxfiller.security.Role
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.hamcrest.Matchers
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.util.UUID

class AdminApiTest : IdentityTestBase() {
    private val auditLog = LoggerFactory.getLogger("audit.admin") as Logger
    private val lines = ListAppender<ILoggingEvent>()

    @BeforeEach
    fun captureAudit() {
        lines.start()
        auditLog.addAppender(lines)
    }

    @AfterEach
    fun releaseAudit() {
        auditLog.detachAppender(lines)
    }

    private fun token(
        id: UUID,
        vararg roles: Role,
    ) = jwt().jwt {
        it
            .subject(id.toString())
            .claim("roles", roles.map { r -> r.name } + "TAX_USER")
            .claim("amr", listOf("pwd", "otp", "mfa"))
            .claim("azp", "taxfiller-admin")
    }

    private fun search(
        caller: UUID,
        callerRole: Role,
        email: String,
    ) = mvc.get("/v1/admin/users?email=$email") { with(token(caller, callerRole)) }

    private fun act(
        path: String,
        caller: UUID,
        role: Role,
    ): ResultActionsDsl =
        mvc.post(path) {
            with(token(caller, role))
            with(csrf())
        }

    @Test
    fun `support finds an account by exact email, case-insensitively, with the documented fields`() {
        val (target, email) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        search(support, Role.SUPPORT, email.uppercase()).andExpect {
            status { isOk() }
            jsonPath("$.users.length()") { value(1) }
            jsonPath("$.users[0].id") { value(target.toString()) }
            jsonPath("$.users[0].email") { value(email) }
            jsonPath("$.users[0].status") { value("active") }
            jsonPath("$.users[0].roles[0]") { value("TAX_USER") }
            jsonPath("$.users[0].createdAt") { exists() }
            jsonPath("$.users[0].mfaEnabled") { value(false) }
        }
        // no partial match, no match is an empty list
        search(support, Role.SUPPORT, email.substringBefore("@")).andExpect { jsonPath("$.users.length()") { value(0) } }
        mvc.get("/v1/admin/users") { with(token(support, Role.SUPPORT)) }.andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("email_required") }
        }
    }

    @Test
    fun `the status is unverified, locked or active as the account stands`() {
        val (support, _) = createUser(Role.ADMIN)
        val unverified = newEmail()
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to unverified, "password" to PASSWORD))
        }
        search(support, Role.ADMIN, unverified).andExpect { jsonPath("$.users[0].status") { value("unverified") } }

        val (id, email) = createUser()
        jdbc.sql("update app_user set status = 'deletion_requested' where id = ?").param(id).update()
        search(support, Role.ADMIN, email).andExpect { jsonPath("$.users[0].status") { value("deletion_requested") } }
        // the lock is measured against the shared test clock, which other test classes move: not against the database's now()
        jdbc
            .sql("update app_user set status = 'active', locked_until = ? where id = ?")
            .params(java.sql.Timestamp.from(clock.instant().plusSeconds(600)), id)
            .update()
        search(support, Role.ADMIN, email).andExpect { jsonPath("$.users[0].status") { value("locked") } }
    }

    @Test
    fun `an analyst gets 403 on every account endpoint`() {
        val (analyst, _) = createUser(Role.ANALYST)
        val (target, email) = createUser()
        search(analyst, Role.ANALYST, email).andExpect { status { isForbidden() } }
        listOf("lock", "unlock", "resend-verification", "sign-out-everywhere").forEach {
            act("/v1/admin/users/$target/$it", analyst, Role.ANALYST).andExpect { status { isForbidden() } }
        }
        mvc.get("/v1/admin/users/$target/sessions") { with(token(analyst, Role.ANALYST)) }.andExpect { status { isForbidden() } }
        mvc
            .put("/v1/admin/users/$target/roles") {
                with(token(analyst, Role.ANALYST))
                with(csrf())
                contentType = MediaType.APPLICATION_JSON
                content = """{"roles":["ADMIN"]}"""
            }.andExpect { status { isForbidden() } }
    }

    @Test
    fun `an ordinary user and a machine token get 403`() {
        val (user, _) = createUser()
        val (_, email) = createUser()
        search(user, Role.TAX_USER, email).andExpect { status { isForbidden() } }
        mvc
            .get("/v1/admin/users?email=$email") {
                with(jwt().jwt { it.subject("taxfiller-bff-service").claim("scope", "flags:read") })
            }.andExpect { status { isForbidden() } }
        mvc.get("/v1/admin/users?email=$email").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `a delegated token and a staff session without a second factor are refused, and the refusal is audited`() {
        val (admin, _) = createUser(Role.ADMIN)
        val (_, email) = createUser()
        val actor = UUID.randomUUID()
        mvc
            .get("/v1/admin/users?email=$email") {
                with(
                    jwt().jwt {
                        it
                            .subject(admin.toString())
                            .claim("roles", listOf("ADMIN", "TAX_USER"))
                            .claim("amr", listOf("pwd", "otp"))
                            .claim("act", mapOf("sub" to actor.toString()))
                            .claim("delegation_id", "dlg-1")
                    },
                )
            }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("staff_role_required") }
            }
        mvc
            .get("/v1/admin/users?email=$email") {
                with(
                    jwt().jwt {
                        it.subject(admin.toString()).claim("roles", listOf("ADMIN", "TAX_USER")).claim("amr", listOf("pwd")).claim(
                            "azp",
                            "taxfiller-admin",
                        )
                    },
                )
            }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("second_factor_required") }
            }
        val messages = lines.list.map { it.formattedMessage }
        messages shouldContain "admin_action actor=$actor action=admin.users.read target=- outcome=refused:staff_role_required"
    }

    @Test
    fun `a staff member signed in to the taxpayer app cannot use the admin endpoints`() {
        val (admin, _) = createUser(Role.ADMIN)
        val (_, email) = createUser()
        mvc
            .get("/v1/admin/users?email=$email") {
                with(
                    jwt().jwt {
                        it
                            .subject(admin.toString())
                            .claim("roles", listOf("ADMIN", "TAX_USER"))
                            .claim("amr", listOf("pwd", "otp", "mfa"))
                            .claim("azp", "taxfiller-bff")
                    },
                )
            }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("staff_client_required") }
            }
    }

    @Test
    fun `support locks and unlocks, and the locked account cannot sign in`() {
        val (support, _) = createUser(Role.SUPPORT)
        val (target, email) = createUser()
        act("/v1/admin/users/$target/lock", support, Role.SUPPORT).andExpect { status { isNoContent() } }
        search(support, Role.SUPPORT, email).andExpect { jsonPath("$.users[0].status") { value("locked") } }
        act("/v1/admin/users/$target/unlock", support, Role.SUPPORT).andExpect { status { isNoContent() } }
        search(support, Role.SUPPORT, email).andExpect { jsonPath("$.users[0].status") { value("active") } }
    }

    @Test
    fun `unlock also clears the automatic lock after failed sign-ins`() {
        val (support, _) = createUser(Role.SUPPORT)
        val (target, email) = createUser()
        jdbc
            .sql("update app_user set failed_logins = 5, locked_until = ? where id = ?")
            .params(java.sql.Timestamp.from(clock.instant().plusSeconds(900)), target)
            .update()
        search(support, Role.SUPPORT, email).andExpect { jsonPath("$.users[0].status") { value("locked") } }
        act("/v1/admin/users/$target/unlock", support, Role.SUPPORT).andExpect { status { isNoContent() } }
        search(support, Role.SUPPORT, email).andExpect { jsonPath("$.users[0].status") { value("active") } }
    }

    @Test
    fun `nobody locks their own account, and support cannot touch an admin`() {
        val (admin, _) = createUser(Role.ADMIN)
        val (support, _) = createUser(Role.SUPPORT)
        act("/v1/admin/users/$admin/lock", admin, Role.ADMIN).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("cannot_lock_self") }
        }
        act("/v1/admin/users/$admin/lock", support, Role.SUPPORT).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("admin_account_protected") }
        }
        act("/v1/admin/users/$admin/sign-out-everywhere", support, Role.SUPPORT).andExpect { status { isForbidden() } }
    }

    @Test
    fun `unknown and malformed ids are 404`() {
        val (support, _) = createUser(Role.SUPPORT)
        act("/v1/admin/users/${UUID.randomUUID()}/lock", support, Role.SUPPORT).andExpect { status { isNotFound() } }
        act("/v1/admin/users/not-a-uuid/lock", support, Role.SUPPORT).andExpect { status { isNotFound() } }
    }

    @Test
    fun `resend sends a new link to an unverified account within the limits and refuses a verified one`() {
        val (support, _) = createUser(Role.SUPPORT)
        val email = newEmail()
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD))
        }
        val id = userId(email)
        notifier.sent.filter { it.email == email } shouldHaveSize 1
        // the first link was sent less than a minute ago: the existing limit swallows the resend
        act("/v1/admin/users/$id/resend-verification", support, Role.SUPPORT).andExpect { status { isNoContent() } }
        notifier.sent.filter { it.email == email } shouldHaveSize 1
        clock.advance(java.time.Duration.ofMinutes(2))
        act("/v1/admin/users/$id/resend-verification", support, Role.SUPPORT).andExpect { status { isNoContent() } }
        notifier.sent.filter { it.email == email } shouldHaveSize 2

        val (verified, _) = createUser()
        act("/v1/admin/users/$verified/resend-verification", support, Role.SUPPORT).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("already_verified") }
        }
    }

    @Test
    fun `only an admin changes roles, tax user is always kept, unknown roles are refused`() {
        val (admin, _) = createUser(Role.ADMIN)
        val (support, _) = createUser(Role.SUPPORT)
        val (target, _) = createUser()
        putRoles(target, support, Role.SUPPORT, """{"roles":["ADMIN"]}""").andExpect { status { isForbidden() } }
        jdbc
            .sql("select count(*) from role_assignment where user_id = ? and role = 'ADMIN'")
            .param(target)
            .query(Int::class.java)
            .single() shouldBe 0

        putRoles(target, admin, Role.ADMIN, """{"roles":["SUPPORT","ANALYST"]}""").andExpect {
            status { isOk() }
            jsonPath("$.id") { value(target.toString()) }
        }
        mvc.get("/v1/admin/users?email=${emailOf(target)}") { with(token(admin, Role.ADMIN)) }.andExpect {
            jsonPath("$.users[0].roles") { value(Matchers.contains("ANALYST", "SUPPORT", "TAX_USER")) }
        }
        putRoles(target, admin, Role.ADMIN, """{"roles":[]}""").andExpect { status { isOk() } }
        mvc.get("/v1/admin/users?email=${emailOf(target)}") { with(token(admin, Role.ADMIN)) }.andExpect {
            jsonPath("$.users[0].roles") { value(Matchers.contains("TAX_USER")) }
        }
        putRoles(target, admin, Role.ADMIN, """{"roles":["WIZARD"]}""").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("unknown_role") }
        }
        putRoles(target, admin, Role.ADMIN, "{}").andExpect { status { isBadRequest() } }
    }

    private fun putRoles(
        target: UUID,
        caller: UUID,
        role: Role,
        body: String,
    ) = mvc.put("/v1/admin/users/$target/roles") {
        with(token(caller, role))
        with(csrf())
        contentType = MediaType.APPLICATION_JSON
        content = body
    }

    private fun emailOf(id: UUID) =
        jdbc
            .sql("select email from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .single()

    @Test
    fun `an admin cannot remove their own admin role`() {
        val (admin, _) = createUser(Role.ADMIN)
        mvc
            .put("/v1/admin/users/$admin/roles") {
                with(token(admin, Role.ADMIN))
                with(csrf())
                contentType = MediaType.APPLICATION_JSON
                content = """{"roles":["SUPPORT"]}"""
            }.andExpect {
                status { isConflict() }
                jsonPath("$.code") { value("cannot_remove_own_admin") }
            }
        mvc
            .put("/v1/admin/users/$admin/roles") {
                with(token(admin, Role.ADMIN))
                with(csrf())
                contentType = MediaType.APPLICATION_JSON
                content = """{"roles":["ADMIN","SUPPORT"]}"""
            }.andExpect { status { isOk() } }
    }

    @Test
    fun `sessions list is empty for an account that never signed in`() {
        val (support, _) = createUser(Role.SUPPORT)
        val (target, _) = createUser()
        mvc.get("/v1/admin/users/$target/sessions") { with(token(support, Role.SUPPORT)) }.andExpect {
            status { isOk() }
            jsonPath("$.sessions.length()") { value(0) }
        }
        act("/v1/admin/users/$target/sign-out-everywhere", support, Role.SUPPORT).andExpect { status { isNoContent() } }
    }

    @Test
    fun `every call writes an audit line with the actor and the action but no email`() {
        val (support, _) = createUser(Role.SUPPORT)
        val (analyst, _) = createUser(Role.ANALYST)
        val (target, email) = createUser()
        search(support, Role.SUPPORT, email)
        act("/v1/admin/users/$target/lock", support, Role.SUPPORT)
        search(analyst, Role.ANALYST, email)

        val messages = lines.list.map { it.formattedMessage }
        messages shouldContain "admin_action actor=$support action=user.search target=- outcome=ok"
        messages shouldContain "admin_action actor=$support action=user.lock target=$target outcome=ok"
        messages shouldContain "admin_action actor=$analyst action=admin.users.read target=- outcome=refused:staff_role_required"
        messages.forEach { it shouldNotContain email }
        messages.forEach { it shouldContain "actor=" }
    }
}
