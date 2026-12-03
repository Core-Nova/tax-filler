package bg.taxfiller.identity

import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.util.UUID

/** D11: the signed-in user lists, ends one and ends all of their own sessions. */
class OwnSessionsTest : IdentityTestBase() {
    private val chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    private val iphone =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"

    private fun bearer(tokens: JsonNode) = "Bearer ${tokens["access_token"].asText()}"

    private fun sessionsOf(auth: String): JsonNode =
        json.readTree(
            mvc
                .get("/v1/users/me/sessions") { header("Authorization", auth) }
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString,
        )["sessions"]

    @Test
    fun `the list shows device, created and last used, marks the current one and carries no address`() {
        val (_, email) = createUser()
        val tokens = bffTokens(email, chrome)
        val raw =
            mvc
                .get("/v1/users/me/sessions") { header("Authorization", bearer(tokens)) }
                .andExpect {
                    status { isOk() }
                    jsonPath("$.sessions.length()") { value(1) }
                    jsonPath("$.sessions[0].device") { value("Chrome on Windows") }
                    jsonPath("$.sessions[0].createdAt") { exists() }
                    jsonPath("$.sessions[0].lastSeenAt") { exists() }
                    jsonPath("$.sessions[0].current") { value(true) }
                }.andReturn()
                .response.contentAsString
        raw shouldNotContain "Mozilla"
        raw shouldNotContain "127.0.0.1"
        raw shouldNotContain "\"ip"
    }

    @Test
    fun `a second sign-in is a second session, the other one is not current, and last used moves on refresh`() {
        val (_, email) = createUser()
        val desktop = bffTokens(email, chrome)
        val phone = bffTokens(email, iphone)
        val list = sessionsOf(bearer(desktop))
        list.size() shouldBe 2
        list.map { it["device"].asText() }.toSet() shouldBe setOf("Chrome on Windows", "Safari on iOS")
        list.count { it["current"].asBoolean() } shouldBe 1
        list.single { it["current"].asBoolean() }["device"].asText() shouldBe "Chrome on Windows"
        sessionsOf(bearer(phone)).single { it["current"].asBoolean() }["device"].asText() shouldBe "Safari on iOS"

        val before = list.single { it["current"].asBoolean() }["lastSeenAt"].asText()
        clock.advance(Duration.ofMinutes(5))
        refresh(desktop["refresh_token"].asText()).andExpect { status { isOk() } }
        val after = sessionsOf(bearer(desktop)).single { it["current"].asBoolean() }["lastSeenAt"].asText()
        (after > before) shouldBe true
    }

    @Test
    fun `signing out one session ends its refresh token and leaves the other`() {
        val (_, email) = createUser()
        val desktop = bffTokens(email, chrome)
        val phone = bffTokens(email, iphone)
        val phoneId = sessionsOf(bearer(desktop)).single { !it["current"].asBoolean() }["id"].asText()

        mvc.delete("/v1/users/me/sessions/$phoneId") { header("Authorization", bearer(desktop)) }.andExpect { status { isNoContent() } }

        sessionsOf(bearer(desktop)).size() shouldBe 1
        refresh(phone["refresh_token"].asText()).andExpect { status { isBadRequest() } }
        refresh(desktop["refresh_token"].asText()).andExpect { status { isOk() } }
        mvc.delete("/v1/users/me/sessions/$phoneId") { header("Authorization", bearer(desktop)) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("session_not_found") }
        }
    }

    @Test
    fun `sign out everywhere ends all sessions, the current one included`() {
        val (id, email) = createUser()
        val a = bffTokens(email, chrome)
        val b = bffTokens(email, iphone)
        mvc.post("/v1/users/me/sessions/sign-out-everywhere") { header("Authorization", bearer(a)) }.andExpect { status { isNoContent() } }
        refresh(a["refresh_token"].asText()).andExpect { status { isBadRequest() } }
        refresh(b["refresh_token"].asText()).andExpect { status { isBadRequest() } }
        mvc
            .get("/v1/users/me/sessions") { with(jwt().jwt { it.subject(id.toString()) }) }
            .andExpect { jsonPath("$.sessions.length()") { value(0) } }
    }

    @Test
    fun `another users session id is not found and stays alive`() {
        val (_, mine) = createUser()
        val (otherId, theirs) = createUser()
        val myTokens = bffTokens(mine, chrome)
        val theirTokens = bffTokens(theirs, chrome)
        val theirSession = sessionsOf(bearer(theirTokens)).single()["id"].asText()

        mvc
            .delete(
                "/v1/users/me/sessions/$theirSession",
            ) { header("Authorization", bearer(myTokens)) }
            .andExpect { status { isNotFound() } }
        sessionsOf(bearer(theirTokens)).size() shouldBe 1
        sessionsOf(bearer(myTokens)).size() shouldBe 1
        mvc
            .get("/v1/users/me/sessions") { with(jwt().jwt { it.subject(otherId.toString()) }) }
            .andExpect { jsonPath("$.sessions.length()") { value(1) } }
    }

    @Test
    fun `a delegated token is refused on the session, profile and second-factor endpoints, and so is a missing token`() {
        val (id, _) = createUser()
        val delegated =
            jwt().jwt {
                it
                    .subject(id.toString())
                    .claim("act", mapOf("sub" to UUID.randomUUID().toString()))
                    .claim("delegation_id", "grant-1")
            }
        mvc.get("/v1/users/me/sessions") { with(delegated) }.andExpect { status { isForbidden() } }
        mvc.delete("/v1/users/me/sessions/${UUID.randomUUID()}") { with(delegated) }.andExpect { status { isForbidden() } }
        mvc.post("/v1/users/me/sessions/sign-out-everywhere") { with(delegated) }.andExpect { status { isForbidden() } }
        mvc.get("/v1/users/me") { with(delegated) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        mvc.get("/v1/users/me/mfa") { with(delegated) }.andExpect { status { isForbidden() } }
        mvc.get("/v1/users/me/sessions").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `the admin list shows the device label too, and no current marker`() {
        val (target, email) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        bffTokens(email, chrome)
        mvc
            .get("/v1/admin/users/$target/sessions") {
                with(
                    jwt().jwt {
                        it
                            .subject(
                                support.toString(),
                            ).claim("roles", listOf("SUPPORT", "TAX_USER"))
                            .claim("amr", listOf("otp"))
                            .claim("azp", "taxfiller-admin")
                    },
                )
            }.andExpect {
                status { isOk() }
                jsonPath("$.sessions[0].device") { value("Chrome on Windows") }
                jsonPath("$.sessions[0].current") { doesNotExist() }
            }
    }
}
