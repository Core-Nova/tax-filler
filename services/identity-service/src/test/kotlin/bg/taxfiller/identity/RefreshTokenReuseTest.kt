package bg.taxfiller.identity

import bg.taxfiller.identity.service.UserSessions
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.web.servlet.ResultActionsDsl
import java.time.Duration

/** D10: refresh tokens rotate, and a rotated token presented again ends the whole session. */
class RefreshTokenReuseTest : IdentityTestBase() {
    @Autowired lateinit var sessions: UserSessions

    private fun ResultActionsDsl.invalidGrant() =
        andExpect {
            status { isBadRequest() }
            jsonPath("$.error") { value("invalid_grant") }
        }

    private fun ResultActionsDsl.newRefreshToken(): String {
        andExpect { status { isOk() } }
        return json.readTree(andReturn().response.contentAsString)["refresh_token"].asText()
    }

    private fun pastGrace() = clock.advance(Duration.ofSeconds(props.refreshReuseGrace.seconds + 1))

    @Test
    fun `every use of a refresh token returns a new one, and the chain keeps working`() {
        val (_, email) = createUser()
        val first = bffTokens(email)["refresh_token"].asText()
        val second = refresh(first).newRefreshToken()
        second shouldNotBe first
        val third = refresh(second).newRefreshToken()
        third shouldNotBe second
        refresh(third).newRefreshToken()
    }

    @Test
    fun `a rotated token presented again is refused and revokes the whole session, the newest token included`() {
        val (id, email) = createUser()
        val first = bffTokens(email)["refresh_token"].asText()
        val second = refresh(first).newRefreshToken()
        val third = refresh(second).newRefreshToken()
        sessions.list(id) shouldHaveSize 1

        pastGrace()
        refresh(first).invalidGrant() // the stolen or replayed old token
        sessions.list(id).shouldBeEmpty()
        refresh(third).invalidGrant() // the legitimate holder is cut off too, and signs in again
        refresh(second).invalidGrant()
    }

    @Test
    fun `reuse ends only the session it belongs to`() {
        val (id, email) = createUser()
        val a = bffTokens(email)["refresh_token"].asText()
        val b = bffTokens(email)["refresh_token"].asText()
        sessions.list(id) shouldHaveSize 2
        val a2 = refresh(a).newRefreshToken()

        pastGrace()
        refresh(a).invalidGrant()
        sessions.list(id) shouldHaveSize 1
        refresh(a2).invalidGrant()
        refresh(b).newRefreshToken()
    }

    @Test
    fun `reuse of one users token does not touch another users session`() {
        val (_, emailA) = createUser()
        val (idB, emailB) = createUser()
        val a = bffTokens(emailA)["refresh_token"].asText()
        val b = bffTokens(emailB)["refresh_token"].asText()
        refresh(a).newRefreshToken()
        pastGrace()
        refresh(a).invalidGrant()
        sessions.list(idB) shouldHaveSize 1
        refresh(b).newRefreshToken()
    }

    @Test
    fun `a token nobody ever issued is refused and revokes nothing`() {
        val (id, email) = createUser()
        val token = bffTokens(email)["refresh_token"].asText()
        refresh("this-token-was-never-issued").invalidGrant()
        sessions.list(id) shouldHaveSize 1
        refresh(token).newRefreshToken()
    }

    @Test
    fun `a session that ended through sign-out forgets its rotated tokens`() {
        val (id, email) = createUser()
        val first = bffTokens(email)["refresh_token"].asText()
        refresh(first).newRefreshToken()
        sessions.revokeAll(id) shouldBe 1
        refresh(first).invalidGrant()
        sessions.list(id).shouldBeEmpty()
    }

    @Test
    fun `reuse inside the grace window is refused but keeps the session, and the newest token still works`() {
        val (id, email) = createUser()
        val first = bffTokens(email)["refresh_token"].asText()
        val second = refresh(first).newRefreshToken()

        clock.advance(Duration.ofSeconds(props.refreshReuseGrace.seconds - 1)) // two callers raced
        refresh(first).invalidGrant()
        sessions.list(id) shouldHaveSize 1
        val third = refresh(second).newRefreshToken()
        third shouldNotBe second
        refresh(third).newRefreshToken()
    }

    @Test
    fun `reuse after the grace window revokes the session, the same token that was harmless before`() {
        val (id, email) = createUser()
        val first = bffTokens(email)["refresh_token"].asText()
        val second = refresh(first).newRefreshToken()
        refresh(first).invalidGrant() // inside the window: harmless
        sessions.list(id) shouldHaveSize 1

        pastGrace()
        refresh(first).invalidGrant()
        sessions.list(id).shouldBeEmpty()
        refresh(second).invalidGrant()
    }
}
