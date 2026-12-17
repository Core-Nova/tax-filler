package bg.taxfiller.identity

import bg.taxfiller.identity.config.SessionCookieCustomizer
import bg.taxfiller.security.Role
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.boot.web.embedded.tomcat.TomcatServletWebServerFactory
import org.springframework.boot.web.server.Cookie.SameSite
import org.springframework.context.annotation.Import
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.context.TestPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.options
import org.springframework.test.web.servlet.post
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

private const val HTTPS_ISSUER = "https://id.example.test"
private const val NON_DEV_MFA_KEY = "a-test-key-that-is-not-the-development-key"

/** D19: headers, CORS and the session cookie of the login pages (http issuer, as in development). */
class SecurityHeadersTest : IdentityTestBase() {
    private fun ResultActionsDsl.hardened() =
        andExpect {
            header { string("X-Content-Type-Options", "nosniff") }
            header { string("Referrer-Policy", "no-referrer") }
            header { string("X-Frame-Options", "DENY") }
            header { string("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()") }
            header { exists("Content-Security-Policy") }
            header { string("Cross-Origin-Embedder-Policy", "require-corp") }
            header { string("Cross-Origin-Opener-Policy", "same-origin") }
            header { string("Cross-Origin-Resource-Policy", "same-origin") }
            header { doesNotExist("Access-Control-Allow-Origin") }
            header { doesNotExist("Access-Control-Allow-Credentials") }
        }

    private fun ResultActionsDsl.noFraming() =
        andExpect {
            header { string("Content-Security-Policy", org.hamcrest.Matchers.containsString("frame-ancestors 'none'")) }
            header { string("Content-Security-Policy", org.hamcrest.Matchers.containsString("default-src 'self'")) }
            header { string("Content-Security-Policy", org.hamcrest.Matchers.containsString("base-uri 'none'")) }
        }

    @Test
    fun `the login page carries the closed header set and no HSTS over plain http`() {
        mvc
            .get("/login") { secure = true }
            .andExpect { status { isOk() } }
            .hardened()
            .noFraming()
            .andExpect {
                header { doesNotExist("Strict-Transport-Security") }
                header { string("Cache-Control", "no-cache, no-store, max-age=0, must-revalidate") }
            }
    }

    @Test
    fun `a failed sign-in and the other public pages carry the same headers`() {
        mvc
            .post("/login") {
                with(csrf())
                param("username", "nobody@example.test")
                param("password", "wrong password")
            }.hardened()
        mvc.get("/login?error").hardened().noFraming()
        mvc.get("/login?logout").hardened().noFraming()
    }

    @Test
    fun `the code pages of the second step carry them too`() {
        val (_, email) = createUser(Role.SUPPORT)
        val session = MockHttpSession()
        mvc
            .post("/login") {
                this.session = session
                with(csrf())
                param("username", email)
                param("password", PASSWORD)
            }.andExpect { redirectedUrl("/login/otp/enrol") }
        mvc
            .get("/login/otp/enrol") { this.session = session }
            .andExpect { status { isOk() } }
            .hardened()
            .noFraming()
        // the verify page: a session held at the code step
        val verifySession = MockHttpSession()
        verifySession.setAttribute(
            bg.taxfiller.identity.config.MfaLoginSession.ATTRIBUTE,
            bg.taxfiller.identity.config.PendingStep.VERIFY,
        )
        mvc.get("/login/otp") { this.session = verifySession }.hardened()
    }

    @Test
    fun `the authorization server endpoints carry them too`() {
        mvc.get("/.well-known/openid-configuration").andExpect { status { isOk() } }.hardened()
        mvc.get("/oauth2/jwks").andExpect { status { isOk() } }.hardened()
    }

    @Test
    fun `cors is off, a cross-origin page gets no permission whatever it asks for`() {
        val paths = listOf("/oauth2/token", "/oauth2/jwks", "/login", "/v1/users", "/v1/users/me", "/.well-known/openid-configuration")
        paths.forEach { path ->
            mvc
                .options(path) {
                    header("Origin", "https://evil.example")
                    header("Access-Control-Request-Method", "POST")
                    header("Access-Control-Request-Headers", "authorization")
                }.andExpect {
                    header { doesNotExist("Access-Control-Allow-Origin") }
                    header { doesNotExist("Access-Control-Allow-Methods") }
                }
            mvc
                .get(path) { header("Origin", "https://evil.example") }
                .andExpect { header { doesNotExist("Access-Control-Allow-Origin") } }
        }
    }

    private fun cookieFor(
        issuer: String,
        secure: Boolean? = null,
        name: String? = null,
    ): TomcatServletWebServerFactory {
        val factory = TomcatServletWebServerFactory()
        factory.session.cookie.name = name
        factory.session.cookie.secure = !(secure ?: false) // start from the opposite so the choice is visible
        SessionCookieCustomizer(props.copy(issuer = issuer, cookieSecure = secure)).customize(factory)
        return factory
    }

    @Test
    fun `the cookie customizer sets HttpOnly and Lax and follows the issuer for Secure`() {
        cookieFor("http://localhost:8081").session.cookie.secure shouldBe false
        cookieFor("https://id.example.test").session.cookie.secure shouldBe true
        cookieFor("http://localhost:8081", secure = true).session.cookie.secure shouldBe true
        cookieFor("https://id.example.test", secure = false).session.cookie.secure shouldBe false
        cookieFor("http://localhost:8081").session.cookie.apply {
            httpOnly shouldBe true
            sameSite shouldBe SameSite.LAX
        }
    }

    @Test
    fun `a __Host- cookie name needs a Secure cookie, or identity does not start (P09)`() {
        cookieFor("https://id.example.test", name = "__Host-identity").session.cookie.secure shouldBe true
        cookieFor("http://localhost:8081", secure = true, name = "__Host-identity").session.cookie.secure shouldBe true
        shouldThrow<IllegalStateException> { cookieFor("http://localhost:8081", name = "__Host-identity") }
        shouldThrow<IllegalStateException> { cookieFor("https://id.example.test", secure = false, name = "__Host-identity") }
        cookieFor("http://localhost:8081", name = "identity_session").session.cookie.secure shouldBe false
    }
}

/** D19 with an https issuer: HSTS on, and a context with the Secure cookie (see below). */
@TestPropertySource(properties = ["taxfiller.identity.issuer=$HTTPS_ISSUER", "taxfiller.identity.mfa.encryption-key=$NON_DEV_MFA_KEY"])
class SecurityHeadersHttpsTest : IdentityTestBase() {
    @Test
    fun `HSTS is sent for one year with subdomains, and only over a secure request`() {
        mvc.get("/login") { secure = true }.andExpect {
            header { string("Strict-Transport-Security", "max-age=31536000 ; includeSubDomains") }
            header { exists("Content-Security-Policy") }
        }
        mvc
            .get("/oauth2/jwks") {
                secure = true
            }.andExpect { header { string("Strict-Transport-Security", "max-age=31536000 ; includeSubDomains") } }
        mvc.get("/login").andExpect { header { doesNotExist("Strict-Transport-Security") } }
    }
}

/** The real session cookie as the servlet container writes it, plain-http issuer. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestBeans::class)
class SessionCookieHttpTest : RealServerSupport() {
    @LocalServerPort var port: Int = 0

    @Test
    fun `the session cookie is HttpOnly and SameSite Lax, not Secure`() {
        val cookie = loginPageCookie(port)
        cookie shouldContain "identity_session="
        cookie shouldContain "HttpOnly"
        cookie shouldContain "SameSite=Lax"
        cookie shouldNotContain "Secure"
        cookie shouldContain "Path=/"
    }
}

/** The same with an https issuer: Secure as well. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestBeans::class)
@TestPropertySource(properties = ["taxfiller.identity.issuer=$HTTPS_ISSUER", "taxfiller.identity.mfa.encryption-key=$NON_DEV_MFA_KEY"])
class SessionCookieHttpsTest : RealServerSupport() {
    @LocalServerPort var port: Int = 0

    @Test
    fun `the session cookie is HttpOnly, Secure and SameSite Lax`() {
        val cookie = loginPageCookie(port)
        cookie shouldContain "HttpOnly"
        cookie shouldContain "Secure"
        cookie shouldContain "SameSite=Lax"
    }
}

abstract class RealServerSupport {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    /** The Set-Cookie header of the first answer from the login page. */
    protected fun loginPageCookie(port: Int): String {
        val response =
            HttpClient
                .newHttpClient()
                .send(HttpRequest.newBuilder(URI("http://localhost:$port/login")).GET().build(), HttpResponse.BodyHandlers.discarding())
        return response
            .headers()
            .allValues("Set-Cookie")
            .firstOrNull { it.startsWith("identity_session=") }
            .orEmpty()
    }
}
