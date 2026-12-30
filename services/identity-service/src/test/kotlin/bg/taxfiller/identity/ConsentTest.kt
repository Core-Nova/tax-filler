package bg.taxfiller.identity

import bg.taxfiller.identity.model.LegalCatalogue
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.context.TestPropertySource
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

/**
 * D15: consents per purpose with version, decision, channel and time; append-only, the newest decision wins. The terms
 * version in force is the one of docs/legal/versions.yaml (V05), and one optional, withdrawable purpose exists for the
 * test only.
 */
@TestPropertySource(
    properties = [
        "taxfiller.identity.consents.purposes.optional_test.version=1",
        "taxfiller.identity.consents.purposes.optional_test.required=false",
        "taxfiller.identity.consents.purposes.optional_test.withdrawable=true",
    ],
)
class ConsentTest : IdentityTestBase() {
    @Autowired lateinit var legal: LegalCatalogue

    /** The terms version in force: the one GET /v1/legal/terms serves. */
    private val terms: String get() = legal.document("terms")!!.version

    private val privacy: String get() = legal.document("privacy")!!.version

    private fun owner(id: UUID) = jwt().jwt { it.subject(id.toString()).claim("roles", listOf("TAX_USER")) }

    private fun consents(id: UUID) = mvc.get("/v1/users/me/consents") { with(owner(id)) }

    private fun decide(
        id: UUID,
        body: Map<String, String>,
    ) = mvc.post("/v1/users/me/consents") {
        with(owner(id))
        contentType = MediaType.APPLICATION_JSON
        content = json.writeValueAsString(body)
    }

    private fun records(id: UUID): List<String> =
        jdbc
            .sql(
                "select purpose || ':' || version || ':' || decision || ':' || coalesce(channel, '-') " +
                    "from consent_record where user_id = ? order by id",
            ).param(id)
            .query(String::class.java)
            .list()

    private fun registerAccepting(channel: String?): UUID {
        val email = newEmail()
        val body = mutableMapOf<String, Any>("email" to email, "password" to PASSWORD, "acceptTerms" to true)
        if (channel != null) body["channel"] = channel
        mvc
            .post("/v1/users") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(body)
            }.andExpect { status { isAccepted() } }
        return userId(email)
    }

    @Test
    fun `a sign-up that accepts the terms records terms and privacy notice at the versions in force, with the channel`() {
        val id = registerAccepting("app")
        records(id) shouldBe listOf("privacy:$privacy:given:app", "terms:$terms:given:app")
        consents(id).andExpect {
            status { isOk() }
            jsonPath("$.requiresAcceptance") { value(false) }
            jsonPath("$.purposes.length()") { value(4) }
            jsonPath("$.purposes[0].purpose") { value("privacy") }
            jsonPath("$.purposes[1].purpose") { value("terms") }
            jsonPath("$.purposes[1].status") { value("given") }
            jsonPath("$.purposes[1].version") { value(terms) }
            jsonPath("$.purposes[1].channel") { value("app") }
            jsonPath("$.purposes[1].withdrawable") { value(false) }
            jsonPath("$.purposes[1].document") { value("terms") }
            jsonPath("$.purposes[1].material") { value(true) }
            jsonPath("$.purposes[1].effectiveDate") { value(legal.document("terms")!!.effective?.toString()) }
            jsonPath("$.purposes[1].appliesOn") { value(legal.document("terms")!!.effective?.toString()) }
            jsonPath("$.purposes[1].changes") { isMap() }
            jsonPath("$.purposes[2].purpose") { value("health_data") }
            jsonPath("$.purposes[2].required") { value(false) }
            jsonPath("$.purposes[2].withdrawable") { value(true) }
            jsonPath("$.purposes[2].status") { value("none") }
            jsonPath("$.purposes[2].requiresAcceptance") { value(false) }
            jsonPath("$.purposes[3].purpose") { value("optional_test") }
            jsonPath("$.purposes[3].document") { value(null) }
            jsonPath("$.purposes[3].status") { value("none") }
            jsonPath("$.purposes[3].requiresAcceptance") { value(false) }
            jsonPath("$.history.length()") { value(2) }
        }
    }

    @Test
    fun `a sign-up without a channel counts as the web, and one that refuses the terms makes no account`() {
        records(registerAccepting(null)) shouldBe listOf("privacy:$privacy:given:web", "terms:$terms:given:web")
        val email = newEmail()
        mvc
            .post("/v1/users") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD, "acceptTerms" to false))
            }.andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("terms_not_accepted") }
            }
        jdbc
            .sql("select count(*) from app_user where email = ?")
            .param(email)
            .query(Int::class.java)
            .single() shouldBe 0
    }

    @Test
    fun `an account without consents, or with an older terms version, must accept the version in force`() {
        val (id, _) = createUser()
        consents(id).andExpect {
            jsonPath("$.requiresAcceptance") { value(true) }
            jsonPath("$.purposes[1].status") { value("none") }
        }
        jdbc
            .sql(
                "insert into consent_record (user_id, purpose, version, decision, channel, decided_at) " +
                    "values (?, 'terms', '2026-01', 'given', 'web', ?), (?, 'privacy', ?, 'given', 'web', ?)",
            ).params(id, java.sql.Timestamp.from(clock.instant()), id, privacy, java.sql.Timestamp.from(clock.instant()))
            .update()
        consents(id).andExpect {
            jsonPath("$.requiresAcceptance") { value(true) }
            jsonPath("$.purposes[0].requiresAcceptance") { value(false) }
            jsonPath("$.purposes[1].requiresAcceptance") { value(true) }
            jsonPath("$.purposes[1].version") { value("2026-01") }
            jsonPath("$.purposes[1].currentVersion") { value(terms) }
        }

        decide(id, mapOf("purpose" to "terms", "version" to terms, "decision" to "given", "channel" to "web")).andExpect {
            status { isOk() }
            jsonPath("$.requiresAcceptance") { value(false) }
            jsonPath("$.history[0].version") { value(terms) }
        }
        // the same decision again adds nothing
        decide(id, mapOf("purpose" to "terms", "version" to terms, "decision" to "given")).andExpect { status { isOk() } }
        records(id).count { it.startsWith("terms:$terms") } shouldBe 1
    }

    @Test
    fun `only the version in force can be accepted, only known purposes exist, required ones cannot be withdrawn`() {
        val (id, _) = createUser()
        decide(id, mapOf("purpose" to "terms", "version" to "2026-01", "decision" to "given")).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("outdated_version") }
        }
        decide(id, mapOf("purpose" to "marketing", "version" to "1", "decision" to "given")).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("unknown_purpose") }
        }
        decide(id, mapOf("purpose" to "terms", "version" to terms, "decision" to "withdrawn")).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("withdrawal_not_allowed") }
        }
        decide(id, mapOf("purpose" to "terms", "version" to terms, "decision" to "maybe")).andExpect {
            status { isBadRequest() }
        }
        records(id) shouldBe emptyList()
    }

    @Test
    fun `an optional purpose is given and withdrawn, the history keeps both and the newest wins`() {
        val (id, _) = createUser()
        decide(id, mapOf("purpose" to "optional_test", "version" to "1", "decision" to "given", "channel" to "app"))
            .andExpect { status { isOk() } }
        clock.advance(java.time.Duration.ofMinutes(5))
        decide(id, mapOf("purpose" to "optional_test", "version" to "1", "decision" to "withdrawn", "channel" to "web")).andExpect {
            status { isOk() }
            jsonPath("$.purposes[3].status") { value("withdrawn") }
            jsonPath("$.purposes[3].channel") { value("web") }
            jsonPath("$.history.length()") { value(2) }
            jsonPath("$.history[0].decision") { value("withdrawn") }
            jsonPath("$.history[1].decision") { value("given") }
        }
        records(id) shouldBe listOf("optional_test:1:given:app", "optional_test:1:withdrawn:web")
    }

    /** The `user.consent_decided` events of [id] in the outbox, oldest first, as `purpose:version:decision`. */
    private fun announced(id: UUID): List<String> =
        jdbc
            .sql(
                "select payload->>'purpose' || ':' || (payload->>'version') || ':' || (payload->>'decision') from outbox_event " +
                    "where subject = 'user.consent_decided' and payload->>'userId' = ? order by created_at, id",
            ).param(id.toString())
            .query(String::class.java)
            .list()

    @Test
    fun `V13 health data is its own optional purpose, given and withdrawn, and every decision is announced once`() {
        val (id, _) = createUser()
        decide(id, mapOf("purpose" to "health_data", "version" to "2", "decision" to "given")).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("outdated_version") }
        }
        decide(id, mapOf("purpose" to "health_data", "version" to "1", "decision" to "given", "channel" to "app")).andExpect {
            status { isOk() }
            jsonPath("$.requiresAcceptance") { value(true) }
            jsonPath("$.purposes[2].purpose") { value("health_data") }
            jsonPath("$.purposes[2].status") { value("given") }
        }
        // the same decision again records and announces nothing
        decide(id, mapOf("purpose" to "health_data", "version" to "1", "decision" to "given")).andExpect { status { isOk() } }
        clock.advance(java.time.Duration.ofMinutes(1))
        decide(id, mapOf("purpose" to "health_data", "version" to "1", "decision" to "withdrawn")).andExpect {
            status { isOk() }
            jsonPath("$.purposes[2].status") { value("withdrawn") }
        }
        records(id) shouldBe listOf("health_data:1:given:app", "health_data:1:withdrawn:web")
        announced(id) shouldBe listOf("health_data:1:given", "health_data:1:withdrawn")
    }

    @Test
    fun `a refused decision announces nothing`() {
        val (id, _) = createUser()
        decide(id, mapOf("purpose" to "terms", "version" to terms, "decision" to "withdrawn")).andExpect { status { isConflict() } }
        announced(id) shouldBe emptyList()
    }

    @Test
    fun `a delegate cannot read or decide the owner's consents`() {
        val (id, _) = createUser()
        val delegated =
            jwt().jwt {
                it
                    .subject(id.toString())
                    .claim("act", mapOf("sub" to UUID.randomUUID().toString()))
                    .claim("delegation_id", "grant-1")
            }
        mvc.get("/v1/users/me/consents") { with(delegated) }.andExpect { status { isForbidden() } }
        mvc
            .post("/v1/users/me/consents") {
                with(delegated)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("purpose" to "terms", "version" to terms, "decision" to "given"))
            }.andExpect { status { isForbidden() } }
        records(id) shouldBe emptyList()
    }
}
