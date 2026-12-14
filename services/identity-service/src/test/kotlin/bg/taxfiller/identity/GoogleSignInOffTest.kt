package bg.taxfiller.identity

import bg.taxfiller.identity.config.GoogleClientConfig
import bg.taxfiller.identity.config.IdTokenClaimsValidator
import bg.taxfiller.identity.model.FeatureFlags
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Clock

/** GS04 with the flag off (the default) and no client id: the Google paths do not exist and nothing shows them. */
class GoogleSignInOffTest : IdentityTestBase() {
    @Test
    fun `every Google path is 404 and the sign-in page has no Google button`() {
        listOf(
            "/oauth2/authorization/google",
            "/login/oauth2/code/google?code=x&state=y",
            "/login/google/terms",
            "/login/google/link?ticket=t",
        ).forEach { mvc.get(it).andExpect { status { isNotFound() } } }
        mvc.post("/login/google/terms") { with(csrf()) }.andExpect { status { isNotFound() } }
        mvc.get("/login").andExpect {
            status { isOk() }
            content { string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("google"))) }
        }
    }

    @Test
    fun `the account API says Google is not available and cannot start a link`() {
        val (id, _) = createUser()
        val owner = jwt().jwt { it.subject(id.toString()).claim("roles", listOf("TAX_USER")) }
        mvc.get("/v1/users/me/sign-in-methods") { with(owner) }.andExpect {
            status { isOk() }
            jsonPath("$.googleAvailable") { value(false) }
            jsonPath("$.methods[0].method") { value("password") }
        }
        mvc.post("/v1/users/me/sign-in-methods/google") { with(owner) }.andExpect { status { isNotFound() } }
    }

    @Test
    fun `with the flag on behind an https issuer a missing client secret stops the start`() {
        val flagOn =
            object : FeatureFlags {
                override fun enabled(key: String) = key == FeatureFlags.GOOGLE_SIGN_IN
            }
        val https = props.copy(issuer = "https://id.example.test", google = props.google.copy(clientId = "id", clientSecret = ""))
        val error = assertThrows<IllegalStateException> { GoogleClientConfig().googleClientRegistrations(https, flagOn, Clock.systemUTC()) }
        error.message!! shouldContain "GOOGLE_CLIENT_SECRET"
        val flagOff =
            object : FeatureFlags {
                override fun enabled(key: String) = false
            }
        GoogleClientConfig().googleClientRegistrations(https, flagOff, Clock.systemUTC())
    }

    @Test
    fun `Google's issuer is accepted with and without https, another issuer only as configured`() {
        IdTokenClaimsValidator.acceptedIssuers("https://accounts.google.com") shouldBe
            setOf("https://accounts.google.com", "accounts.google.com")
        IdTokenClaimsValidator.acceptedIssuers("http://127.0.0.1:9/") shouldBe setOf("http://127.0.0.1:9")
    }
}
