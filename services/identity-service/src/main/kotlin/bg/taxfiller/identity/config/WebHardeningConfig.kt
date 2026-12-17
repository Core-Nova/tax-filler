package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import org.springframework.boot.web.server.Cookie.SameSite
import org.springframework.boot.web.server.WebServerFactoryCustomizer
import org.springframework.boot.web.servlet.server.AbstractServletWebServerFactory
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer
import org.springframework.security.web.header.writers.CrossOriginEmbedderPolicyHeaderWriter.CrossOriginEmbedderPolicy
import org.springframework.security.web.header.writers.CrossOriginOpenerPolicyHeaderWriter.CrossOriginOpenerPolicy
import org.springframework.security.web.header.writers.CrossOriginResourcePolicyHeaderWriter.CrossOriginResourcePolicy
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy

/**
 * Response headers of every identity-service response (D19). The login pages are top-level navigations from the
 * BFF's redirect, nothing embeds them and nothing needs a browser feature, so the policy is closed: no framing,
 * no sniffing, no referrer, no device features, HSTS (one year, subdomains) only when the issuer is https.
 */
object SecurityHeaders {
    const val CSP = "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' http://localhost:*"
    const val PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"
    const val HSTS_SECONDS = 31_536_000L

    fun apply(
        headers: HeadersConfigurer<HttpSecurity>,
        https: Boolean,
    ) {
        headers.contentTypeOptions { }
        headers.contentSecurityPolicy { it.policyDirectives(CSP) }
        headers.referrerPolicy { it.policy(ReferrerPolicy.NO_REFERRER) }
        headers.permissionsPolicy { it.policy(PERMISSIONS_POLICY) }
        headers.crossOriginEmbedderPolicy { it.policy(CrossOriginEmbedderPolicy.REQUIRE_CORP) }
        headers.crossOriginOpenerPolicy { it.policy(CrossOriginOpenerPolicy.SAME_ORIGIN) }
        headers.crossOriginResourcePolicy { it.policy(CrossOriginResourcePolicy.SAME_ORIGIN) }
        headers.httpStrictTransportSecurity {
            if (https) it.maxAgeInSeconds(HSTS_SECONDS).includeSubDomains(true) else it.disable()
        }
    }
}

/**
 * The session cookie: HttpOnly and SameSite=Lax always, Secure when the issuer is https (or as `cookie-secure`
 * says). Lax is what the sign-in needs: the BFF sends the browser to the authorize endpoint with a top-level GET,
 * which carries a Lax cookie, and the redirect back to the BFF needs no identity cookie. Runs after Boot's own
 * binding of `server.servlet.session.cookie.*` so it has the last word.
 */
class SessionCookieCustomizer(
    private val props: IdentityProperties,
) : WebServerFactoryCustomizer<AbstractServletWebServerFactory>,
    Ordered {
    override fun customize(factory: AbstractServletWebServerFactory) {
        val cookie = factory.session.cookie
        cookie.httpOnly = true
        cookie.sameSite = SameSite.LAX
        cookie.secure = props.cookieSecure ?: props.issuer.startsWith("https://")
        // a browser drops a __Host- cookie that is not Secure, so every sign-in would fail without a word (P09): refuse to start
        check(cookie.name?.startsWith(HOST_PREFIX) != true || cookie.secure == true) {
            "IDENTITY_COOKIE_NAME has the $HOST_PREFIX prefix but the cookie is not Secure: set IDENTITY_COOKIE_SECURE=true"
        }
    }

    private companion object {
        const val HOST_PREFIX = "__Host-"
    }

    override fun getOrder(): Int = Ordered.LOWEST_PRECEDENCE
}

@Configuration
class WebHardeningConfig {
    @Bean
    fun sessionCookieCustomizer(props: IdentityProperties): SessionCookieCustomizer = SessionCookieCustomizer(props)
}
