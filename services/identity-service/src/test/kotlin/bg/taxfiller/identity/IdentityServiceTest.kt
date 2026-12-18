package bg.taxfiller.identity

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.security.Role
import bg.taxfiller.security.TokenVerifier
import com.fasterxml.jackson.databind.ObjectMapper
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.source.ImmutableJWKSet
import com.nimbusds.jose.proc.SecurityContext
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.web.util.UriComponentsBuilder
import java.security.MessageDigest
import java.util.Base64
import java.util.UUID

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestBeans::class)
class IdentityServiceTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        const val REDIRECT = "http://localhost:8080/api/v1/auth/callback"
        const val PASSWORD = "correct horse battery"
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var notifier: CapturingNotifier

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var props: IdentityProperties

    private fun newEmail() = "test-${UUID.randomUUID().toString().take(8)}@example.test"

    private fun register(
        email: String,
        password: String = PASSWORD,
    ) = mvc.post("/v1/users") {
        contentType = MediaType.APPLICATION_JSON
        content = json.writeValueAsString(mapOf("email" to email, "password" to password))
    }

    private fun registerAndVerify(email: String = newEmail()): String {
        register(email).andExpect { status { isAccepted() } }
        mvc
            .post("/v1/users/verify") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("token" to notifier.tokenFor(email)))
            }.andExpect { status { isNoContent() } }
        return email
    }

    private data class Pkce(
        val verifier: String,
        val challenge: String,
    )

    private fun pkce(): Pkce {
        val verifier =
            Base64.getUrlEncoder().withoutPadding().encodeToString(UUID.randomUUID().toString().toByteArray()) + "-padding-to-43-chars"
        val digest = MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII))
        return Pkce(verifier, Base64.getUrlEncoder().withoutPadding().encodeToString(digest))
    }

    /** Walks the browser part of the flow and returns the authorization code. */
    private fun authorize(
        email: String,
        pkce: Pkce,
        password: String = PASSWORD,
    ): String? {
        val session = MockHttpSession()
        val authorizeUrl =
            UriComponentsBuilder
                .fromPath("/oauth2/authorize")
                .queryParam("response_type", "code")
                .queryParam("client_id", props.clients.bff.id)
                .queryParam("redirect_uri", REDIRECT)
                .queryParam("scope", "openid")
                .queryParam("state", "state-123")
                .queryParam("code_challenge", pkce.challenge)
                .queryParam("code_challenge_method", "S256")
                .build()
                .toUriString()

        mvc
            .get(authorizeUrl) {
                this.session = session
                accept = MediaType.TEXT_HTML
            }.andExpect {
                status { is3xxRedirection() }
                redirectedUrlPattern("**/login")
            }

        val login =
            mvc
                .post("/login") {
                    this.session = session
                    with(csrf())
                    param("username", email)
                    param("password", password)
                }.andReturn()
        val afterLogin = login.response.redirectedUrl ?: return null
        if (afterLogin.contains("/login?error")) return null

        val result =
            mvc
                .get(authorizeUrl) {
                    this.session = session
                    accept = MediaType.TEXT_HTML
                }.andReturn()
        val location = result.response.redirectedUrl ?: return null
        location shouldContain REDIRECT
        location shouldContain "state=state-123"
        return UriComponentsBuilder
            .fromUriString(location)
            .build()
            .queryParams
            .getFirst("code")
    }

    private fun exchange(
        code: String,
        verifier: String,
    ) = mvc.post("/oauth2/token") {
        with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
        param("grant_type", "authorization_code")
        param("code", code)
        param("redirect_uri", REDIRECT)
        param("code_verifier", verifier)
    }

    @Test
    fun `registration answers the same for new and existing addresses`() {
        val email = newEmail()
        val first =
            register(email)
                .andExpect { status { isAccepted() } }
                .andReturn()
                .response.contentAsString
        val second =
            register(email)
                .andExpect { status { isAccepted() } }
                .andReturn()
                .response.contentAsString
        second shouldBe first
        jdbc
            .sql("select count(*) from app_user where email = ?")
            .param(email)
            .query(Int::class.java)
            .single() shouldBe 1
    }

    @Test
    fun `weak and malformed input is refused`() {
        register(newEmail(), "short").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("weak_password") }
        }
        register(newEmail(), "aaaaaaaaaaaa").andExpect { status { isBadRequest() } }
        register("not-an-email").andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("validation_failed") }
        }
    }

    @Test
    fun `passwords are stored as argon2 hashes and tokens as hashes`() {
        val email = newEmail()
        register(email)
        val hash =
            jdbc
                .sql("select password_hash from app_user where email = ?")
                .param(email)
                .query(String::class.java)
                .single()
        hash shouldContain "\$argon2id\$"
        hash shouldNotContain PASSWORD
        val token = notifier.tokenFor(email)
        jdbc
            .sql("select count(*) from one_time_token where token_hash = ?")
            .param(token)
            .query(Int::class.java)
            .single() shouldBe 0
    }

    @Test
    fun `a verification link works once`() {
        val email = newEmail()
        register(email)
        val body = json.writeValueAsString(mapOf("token" to notifier.tokenFor(email)))
        mvc
            .post("/v1/users/verify") {
                contentType = MediaType.APPLICATION_JSON
                content = body
            }.andExpect { status { isNoContent() } }
        mvc
            .post("/v1/users/verify") {
                contentType = MediaType.APPLICATION_JSON
                content = body
            }.andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("invalid_or_expired_link") }
            }
    }

    @Test
    fun `an unverified account cannot sign in`() {
        val email = newEmail()
        register(email)
        authorize(email, pkce()) shouldBe null
    }

    @Test
    fun `full sign-in flow issues a token that other services accept`() {
        val email = registerAndVerify()
        val pkce = pkce()
        val code = authorize(email, pkce)
        code shouldNotBe null

        val tokenResponse =
            exchange(code!!, pkce.verifier)
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        val tokens = json.readTree(tokenResponse)
        val access = tokens["access_token"].asText()
        tokens["refresh_token"].asText().isNotBlank() shouldBe true
        tokens["id_token"].asText().isNotBlank() shouldBe true
        // ten-minute access token
        (tokens["expires_in"].asInt() in 590..600) shouldBe true

        // verify with the same library every other service uses, against the published keys
        val jwks =
            mvc
                .get("/oauth2/jwks")
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        val verifier = TokenVerifier(ImmutableJWKSet<SecurityContext>(JWKSet.parse(jwks)), props.issuer, props.audience)
        val principal = verifier.verify(access)
        val userId =
            jdbc
                .sql("select id from app_user where email = ?")
                .param(email)
                .query(UUID::class.java)
                .single()
        principal.subject shouldBe userId.toString()
        principal.roles shouldBe setOf(Role.TAX_USER)
        principal.actor shouldBe null
        principal.sessionId shouldNotBe null
        // the subject is an id: the address never appears in the token
        String(Base64.getUrlDecoder().decode(access.split('.')[1])) shouldNotContain email

        mvc.get("/v1/users/me") { header("Authorization", "Bearer $access") }.andExpect {
            status { isOk() }
            jsonPath("$.email") { value(email) }
            jsonPath("$.roles[0]") { value("TAX_USER") }
        }
    }

    @Test
    fun `the code cannot be exchanged with a wrong verifier, or twice`() {
        val email = registerAndVerify()
        val pkce = pkce()
        val code = authorize(email, pkce)!!
        exchange(code, pkce().verifier).andExpect { status { isBadRequest() } }

        val pkce2 = pkce()
        val code2 = authorize(email, pkce2)!!
        exchange(code2, pkce2.verifier).andExpect { status { isOk() } }
        exchange(code2, pkce2.verifier).andExpect { status { isBadRequest() } }
    }

    @Test
    fun `a wrong password fails and the account locks after five failures`() {
        val email = registerAndVerify()
        repeat(5) { authorize(email, pkce(), password = "wrong password $it") shouldBe null }
        // now even the right password is refused
        authorize(email, pkce()) shouldBe null
        jdbc
            .sql("select locked_until is not null from app_user where email = ?")
            .param(email)
            .query(Boolean::class.java)
            .single() shouldBe
            true
    }

    @Test
    fun `calls with the owner's bearer token neither lift the lock nor reset the count`() {
        val email = registerAndVerify()
        val pkce = pkce()
        val access =
            json
                .readTree(exchange(authorize(email, pkce)!!, pkce.verifier).andReturn().response.contentAsString)["access_token"]
                .asText()
        val tokenCall = { mvc.get("/v1/users/me") { header("Authorization", "Bearer $access") }.andExpect { status { isOk() } } }
        // four wrong guesses with token calls in between still add up to the lock on the fifth
        repeat(4) {
            authorize(email, pkce(), password = "wrong password $it") shouldBe null
            tokenCall()
        }
        authorize(email, pkce(), password = "wrong password 4") shouldBe null
        // and a token call after the lock leaves it in place
        tokenCall()
        authorize(email, pkce()) shouldBe null
        jdbc
            .sql("select failed_logins from app_user where email = ?")
            .param(email)
            .query(Int::class.java)
            .single() shouldBe 5
    }

    @Test
    fun `a password sign-in clears the count of earlier wrong guesses`() {
        val email = registerAndVerify()
        repeat(4) { authorize(email, pkce(), password = "wrong password $it") shouldBe null }
        authorize(email, pkce()) shouldNotBe null
        jdbc
            .sql("select failed_logins from app_user where email = ?")
            .param(email)
            .query(Int::class.java)
            .single() shouldBe 0
    }

    @Test
    fun `account endpoints need a token and discovery is public`() {
        mvc.get("/v1/users/me").andExpect { status { isUnauthorized() } }
        mvc.get("/v1/users/me") { accept = MediaType.APPLICATION_JSON }.andExpect { status { isUnauthorized() } }
        mvc.get("/.well-known/openid-configuration").andExpect {
            status { isOk() }
            jsonPath("$.issuer") { value(props.issuer) }
        }
        mvc.get("/actuator/health").andExpect { status { isOk() } }
    }

    @Test
    fun `an authorize request without PKCE is refused`() {
        val email = registerAndVerify()
        val session = MockHttpSession()
        mvc.post("/login") {
            this.session = session
            with(csrf())
            param("username", email)
            param("password", PASSWORD)
        }
        val result =
            mvc
                .get("/oauth2/authorize?response_type=code&client_id=${props.clients.bff.id}&redirect_uri=$REDIRECT&scope=openid&state=s") {
                    this.session = session
                }.andReturn()
        val location = result.response.redirectedUrl ?: ""
        (location.contains("error=invalid_request") || result.response.status == 400) shouldBe true
    }

    @Test
    fun `only one mail is sent per registration and none for a verified duplicate`() {
        val email = registerAndVerify()
        val before = notifier.sent.filter { it.email == email }
        before shouldHaveSize 1
        register(email)
        notifier.sent.filter { it.email == email } shouldHaveSize 1
    }
}
