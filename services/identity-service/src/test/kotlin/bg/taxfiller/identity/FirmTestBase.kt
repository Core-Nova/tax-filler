package bg.taxfiller.identity

import bg.taxfiller.identity.model.Base32
import bg.taxfiller.identity.model.Totp
import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import org.springframework.web.util.UriComponentsBuilder
import java.security.MessageDigest
import java.time.Duration
import java.util.Base64
import java.util.UUID

/**
 * Shared set-up of the firm tenancy tests (AX04): accounts with a second factor, firms made through the real endpoint,
 * a browser sign-in that passes the code step, and tokens as the resource server sees them. Synthetic data only.
 */
abstract class FirmTestBase : IdentityTestBase() {
    @Autowired lateinit var firmInvitesSent: CapturingFirmInvitationNotifier

    /** An account (with [roles] on top of TAX_USER) and its confirmed TOTP secret. */
    protected data class Account(
        val id: UUID,
        val email: String,
        val secret: String,
    )

    protected fun accountWithSecondFactor(vararg roles: Role): Account {
        val (id, email) = createUser(*roles)
        return Account(id, email, enrolSecondFactor(id))
    }

    /** Enrols and confirms TOTP through the self-service API; the clock then moves past the used time step. */
    protected fun enrolSecondFactor(id: UUID): String {
        val enrolment =
            mvc
                .post("/v1/users/me/mfa/enrol") { with(selfIn(id, sessionOf(id))) }
                .andReturn()
                .response.contentAsString
        val secret = json.readTree(enrolment)["secret"].asText()
        mvc
            .post("/v1/users/me/mfa/activate") {
                with(self(id))
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("code" to codeFor(secret)))
            }.andExpect { status { isOk() } }
        clock.advance(Duration.ofSeconds(STEP))
        return secret
    }

    protected fun codeFor(secret: String): String = Totp.code(Base32.decode(secret), Totp.stepAt(clock.instant()))

    /** The person's own token as the resource server sees it (no firm), with a second factor. */
    protected fun self(
        id: UUID,
        vararg roles: Role,
    ): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", roles.map { r -> r.name } + "TAX_USER")
                .claim("amr", listOf("pwd", "otp", "mfa"))
                .claim("azp", "taxfiller-bff")
        }

    /** [self] in the person's session [sid] (G17: a second-factor enrolment needs a recent sign-in of that session). */
    protected fun selfIn(
        id: UUID,
        sid: String,
    ): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf("TAX_USER"))
                .claim("amr", listOf("pwd"))
                .claim("azp", "taxfiller-bff")
                .claim("sid", sid)
        }

    /** A firm member's token: active firm [firm], firm roles [roles], second factor used. */
    protected fun member(
        id: UUID,
        firm: String,
        vararg roles: String,
    ): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf("TAX_USER", "ACCOUNTANT"))
                .claim("amr", listOf("pwd", "otp", "mfa"))
                .claim("azp", "taxfiller-bff")
                .claim("ws", firm)
                .claim("ws_roles", roles.toList())
        }

    /** Creates a firm through `POST /v1/firms` with [owner] as partner; returns the firm id. */
    protected fun createFirm(
        owner: Account,
        name: String = "Sample Accounting Ltd",
    ): String {
        val body =
            mvc
                .post("/v1/firms") {
                    with(self(owner.id, Role.ACCOUNTANT))
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("name" to name, "acceptances" to firmAcceptances()))
                }.andExpect { status { isCreated() } }
                .andReturn()
                .response.contentAsString
        return json.readTree(body)["id"].asText()
    }

    /** Invites [email] with [roles] as the partner of [firm] and accepts as [joiner]; returns the member record. */
    protected fun join(
        partner: Account,
        firm: String,
        joiner: UUID,
        email: String,
        vararg roles: String,
    ): JsonNode {
        invite(partner.id, firm, email, *roles).andExpect { status { isCreated() } }
        return body(acceptInvite(joiner, firmInvitesSent.codeFor(email)).andExpect { status { isCreated() } })
    }

    protected fun invite(
        partner: UUID,
        firm: String,
        email: String,
        vararg roles: String,
    ): ResultActionsDsl =
        mvc.post("/v1/invites") {
            with(member(partner, firm, "partner"))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to email, "roles" to roles.toList()))
        }

    protected fun acceptInvite(
        id: UUID,
        code: String,
    ): ResultActionsDsl =
        mvc.post("/v1/invites/accept") {
            with(self(id))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("code" to code))
        }

    protected fun body(result: ResultActionsDsl): JsonNode = json.readTree(result.andReturn().response.contentAsString)

    protected fun membershipId(
        firm: String,
        user: UUID,
    ): String =
        jdbc
            .sql("select id from membership where firm_id = ?::uuid and user_id = ?")
            .params(firm, user)
            .query(UUID::class.java)
            .single()
            .toString()

    protected fun outbox(
        subject: String,
        firm: String,
    ): List<JsonNode> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload->>'firmId' = ? order by created_at, ctid")
            .params(subject, firm)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    /** Where the password step of a browser sign-in through the BFF client sends [email]. */
    protected fun passwordStep(email: String): String? {
        val session = MockHttpSession()
        mvc.get(authorizeUrl(Pkce())) {
            this.session = session
            accept = MediaType.TEXT_HTML
        }
        return mvc
            .post("/login") {
                this.session = session
                with(csrf())
                param("username", email)
                param("password", PASSWORD)
            }.andReturn()
            .response.redirectedUrl
    }

    /** A full browser sign-in through the BFF client with the code step; returns the token response. */
    protected fun signIn(account: Account): JsonNode {
        clock.advance(Duration.ofSeconds(STEP))
        val pkce = Pkce()
        val session = MockHttpSession()
        mvc.get(authorizeUrl(pkce)) {
            this.session = session
            accept = MediaType.TEXT_HTML
        }
        mvc.post("/login") {
            this.session = session
            with(csrf())
            param("username", account.email)
            param("password", PASSWORD)
        }
        val saved =
            mvc
                .post("/login/otp") {
                    this.session = session
                    with(csrf())
                    param("code", codeFor(account.secret))
                }.andReturn()
                .response.redirectedUrl!!
        val redirect =
            mvc
                .get(saved) {
                    this.session = session
                    accept = MediaType.TEXT_HTML
                }.andReturn()
                .response.redirectedUrl!!
        val code =
            UriComponentsBuilder
                .fromUriString(redirect)
                .build()
                .queryParams
                .getFirst("code")!!
        val tokens =
            mvc
                .post("/oauth2/token") {
                    with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
                    param("grant_type", "authorization_code")
                    param("code", code)
                    param("redirect_uri", redirectUri())
                    param("code_verifier", pkce.verifier)
                }.andReturn()
                .response.contentAsString
        return json.readTree(tokens)
    }

    private class Pkce(
        val verifier: String =
            Base64.getUrlEncoder().withoutPadding().encodeToString(UUID.randomUUID().toString().toByteArray()) + "-pad-to-43-chars",
    ) {
        val challenge: String =
            Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
    }

    private fun redirectUri(): String =
        props.clients.bff.redirectUris
            .first()

    private fun authorizeUrl(pkce: Pkce): String =
        UriComponentsBuilder
            .fromPath("/oauth2/authorize")
            .queryParam("response_type", "code")
            .queryParam("client_id", props.clients.bff.id)
            .queryParam("redirect_uri", redirectUri())
            .queryParam("scope", "openid")
            .queryParam("state", "s")
            .queryParam("code_challenge", pkce.challenge)
            .queryParam("code_challenge_method", "S256")
            .build()
            .toUriString()

    private companion object {
        const val STEP = 31L
    }
}
