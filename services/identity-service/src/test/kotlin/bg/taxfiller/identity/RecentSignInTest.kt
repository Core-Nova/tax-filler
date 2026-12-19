package bg.taxfiller.identity

import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.util.Base64
import java.util.UUID

/** G17: changes of the second factor and sign-in methods need a recent sign-in of the session; "sign out all others". */
class RecentSignInTest : IdentityTestBase() {
    private val chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    private val iphone =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"

    private fun bearer(tokens: JsonNode) = "Bearer ${tokens["access_token"].asText()}"

    private fun sidOf(tokens: JsonNode): String {
        val payload = tokens["access_token"].asText().split('.')[1]
        return json.readTree(Base64.getUrlDecoder().decode(payload))["sid"].asText()
    }

    private fun enrol(auth: String): ResultActionsDsl = mvc.post("/v1/users/me/mfa/enrol") { header("Authorization", auth) }

    private fun reauthenticate(
        auth: String,
        password: String,
    ): ResultActionsDsl =
        mvc.post("/v1/users/me/reauthentication/password") {
            header("Authorization", auth)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("password" to password))
        }

    @Test
    fun `a fresh sign-in counts for five minutes, then the change waits for the password typed again`() {
        val (_, email) = createUser()
        val tokens = bffTokens(email, chrome)
        enrol(bearer(tokens)).andExpect { status { isOk() } }

        clock.advance(Duration.ofMinutes(6))
        enrol(bearer(tokens)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("reauthentication_required") }
        }
        reauthenticate(bearer(tokens), "not the password").andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("wrong_password") }
        }
        enrol(bearer(tokens)).andExpect { status { isForbidden() } }
        reauthenticate(bearer(tokens), PASSWORD).andExpect {
            status { isOk() }
            header { string("Cache-Control", "no-store") }
            jsonPath("$.recentUntil") { exists() }
        }
        enrol(bearer(tokens)).andExpect { status { isOk() } }
    }

    @Test
    fun `a sign-in riding on an older browser sign-in is not recent, and a re-authentication counts only for its own session`() {
        val (_, email) = createUser()
        val browser = MockHttpSession()
        val first = bffTokens(email, chrome, browser)
        clock.advance(Duration.ofMinutes(7))
        val second = ssoTokens(browser)
        (sidOf(second) == sidOf(first)) shouldBe false
        enrol(bearer(second)).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("reauthentication_required") }
        }
        reauthenticate(bearer(first), PASSWORD).andExpect { status { isOk() } }
        enrol(bearer(second)).andExpect { status { isForbidden() } }
        enrol(bearer(first)).andExpect { status { isOk() } }
    }

    @Test
    fun `another person's session id counts for nothing`() {
        val (mine, _) = createUser()
        val (theirs, _) = createUser()
        val theirSession = sessionOf(theirs)
        val borrowed = jwt().jwt { it.subject(mine.toString()).claim("sid", theirSession) }
        mvc.post("/v1/users/me/mfa/enrol") { with(borrowed) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("reauthentication_required") }
        }
        mvc
            .post("/v1/users/me/reauthentication/password") {
                with(borrowed)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }.andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("session_not_found") }
            }
        val noSession = jwt().jwt { it.subject(mine.toString()) }
        mvc.post("/v1/users/me/mfa/enrol") { with(noSession) }.andExpect { status { isForbidden() } }
    }

    @Test
    fun `wrong passwords lock the re-authentication like failed sign-ins`() {
        // the lock is written with the database's time: the shared test clock may have been moved on by other tests
        // test-quality: allow-clock the shared test clock is reset to the real instant so it agrees with the database's now()
        clock.set(java.time.Instant.now())
        val (id, _) = createUser()
        val token = jwt().jwt { it.subject(id.toString()).claim("sid", sessionOf(id, null)) }
        repeat(5) {
            mvc
                .post("/v1/users/me/reauthentication/password") {
                    with(token)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("password" to "wrong-$it"))
                }.andExpect { status { isForbidden() } }
        }
        mvc
            .post("/v1/users/me/reauthentication/password") {
                with(token)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }.andExpect {
                status { isTooManyRequests() }
                jsonPath("$.code") { value("too_many_attempts") }
            }
    }

    @Test
    fun `sign out all others ends the other sessions and their refresh tokens and keeps this one`() {
        val (id, email) = createUser()
        val desktop = bffTokens(email, chrome)
        val phone = bffTokens(email, iphone)
        val tablet = bffTokens(email, iphone)
        val ended =
            json.readTree(
                mvc
                    .post("/v1/users/me/sessions/sign-out-others") { header("Authorization", bearer(desktop)) }
                    .andExpect { status { isOk() } }
                    .andReturn()
                    .response.contentAsString,
            )["ended"]
        ended.map { it.asText() }.toSet() shouldBe setOf(sidOf(phone), sidOf(tablet))
        refresh(phone["refresh_token"].asText()).andExpect { status { isBadRequest() } }
        refresh(tablet["refresh_token"].asText()).andExpect { status { isBadRequest() } }
        refresh(desktop["refresh_token"].asText()).andExpect { status { isOk() } }
        mvc.get("/v1/users/me/sessions") { with(jwt().jwt { it.subject(id.toString()) }) }.andExpect {
            jsonPath("$.sessions.length()") { value(1) }
        }
    }

    @Test
    fun `sign out all others needs the caller's own session and never ends another person's`() {
        val (mine, _) = createUser()
        val (theirs, theirEmail) = createUser()
        val theirTokens = bffTokens(theirEmail, chrome)
        mvc.post("/v1/users/me/sessions/sign-out-others") { with(jwt().jwt { it.subject(mine.toString()) }) }.andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("session_required") }
        }
        // a foreign session id keeps nothing of mine and ends nothing of theirs
        val borrowed = jwt().jwt { it.subject(mine.toString()).claim("sid", sidOf(theirTokens)) }
        mvc.post("/v1/users/me/sessions/sign-out-others") { with(borrowed) }.andExpect {
            status { isOk() }
            jsonPath("$.ended.length()") { value(0) }
        }
        refresh(theirTokens["refresh_token"].asText()).andExpect { status { isOk() } }
        mvc.get("/v1/users/me/sessions") { with(jwt().jwt { it.subject(theirs.toString()) }) }.andExpect {
            jsonPath("$.sessions.length()") { value(1) }
        }
    }

    @Test
    fun `a delegated token is refused on the new endpoints`() {
        val (id, _) = createUser()
        val delegated =
            jwt().jwt {
                it
                    .subject(id.toString())
                    .claim("sid", sessionOf(id))
                    .claim("act", mapOf("sub" to UUID.randomUUID().toString()))
                    .claim("delegation_id", "grant-1")
            }
        mvc.post("/v1/users/me/sessions/sign-out-others") { with(delegated) }.andExpect { status { isForbidden() } }
        mvc
            .post("/v1/users/me/reauthentication/password") {
                with(delegated)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }.andExpect { status { isForbidden() } }
        mvc.post("/v1/users/me/mfa/enrol") { with(delegated) }.andExpect { status { isForbidden() } }
    }
}
