package bg.taxfiller.identity

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.model.LegalCatalogue
import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.repository.WorkspaceRepository
import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.BeforeEach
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
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.web.util.UriComponentsBuilder
import java.security.MessageDigest
import java.util.Base64
import java.util.UUID

/** Shared set-up of the identity integration tests: real PostgreSQL schema, a hand-moved clock, a capturing notifier. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestBeans::class)
abstract class IdentityTestBase {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }

        const val PASSWORD = "correct horse battery"
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var notifier: CapturingNotifier

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var props: IdentityProperties

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var legalCatalogue: LegalCatalogue

    /**
     * The context, and so the clock, is shared by many test classes, and several of them move it. Every test starts from the
     * real current instant (so it agrees with the database's now()) and from an empty reset-request counter table (its
     * rows carry the time of whatever clock wrote them). A test that needs another time sets it itself.
     */
    @BeforeEach
    fun resetSharedState() {
        // test-quality: allow-clock the shared test clock is deliberately reset to the real instant so it agrees with the database's now()
        clock.set(java.time.Instant.now())
        jdbc.sql("delete from rate_limit_hit").update()
    }

    /** `acceptances` of a request body (V46): these documents at the version in force. */
    protected fun accepting(vararg documents: String): List<Map<String, String>> =
        documents.map { mapOf("document" to it, "version" to legalCatalogue.document(it)!!.version) }

    /** What the creator of a firm accepts for it (V46). */
    protected fun firmAcceptances() = accepting("accountant-terms", "data-processing-addendum")

    protected fun newEmail() = "test-${UUID.randomUUID().toString().take(8)}@example.test"

    /**
     * Registers and verifies an account through the public endpoints, then gives it [roles] on top of TAX_USER. An
     * ACCOUNTANT also gets a verified accountant profile (N01), as staff approval would give it.
     */
    protected fun createUser(vararg roles: Role): Pair<UUID, String> {
        val email = newEmail()
        mvc
            .post("/v1/users") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD))
            }
        mvc.post("/v1/users/verify") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("token" to notifier.tokenFor(email)))
        }
        val id = userId(email)
        roles.forEach {
            jdbc
                .sql(
                    "insert into role_assignment (user_id, role) values (?, ?) on conflict do nothing",
                ).params(id, it.name)
                .update()
        }
        if (Role.ACCOUNTANT in roles) verifiedAccountantProfile(id)
        return id to email
    }

    /** A verified accountant profile with a neutral name, as if staff had approved it; the tier (AC02) and own workspace (AC03) follow. */
    protected fun verifiedAccountantProfile(id: UUID) {
        jdbc
            .sql(
                "insert into accountant_profile (user_id, display_name, status, submitted_at, decided_at, decision_reason, updated_at) " +
                    "values (?, 'Test accountant', 'verified', now(), now(), 'documents_ok', now()) on conflict (user_id) do nothing",
            ).param(id)
            .update()
        jdbc.sql(AccountTierRepository.SYNC_SQL).param(id).update()
        jdbc.sql(WorkspaceRepository.ENSURE_OWN_SQL).param(id).update()
    }

    /** A full browser sign-in through the BFF client (authorize, login, token); returns the token response. */
    protected fun bffTokens(
        email: String,
        userAgent: String? = null,
        session: MockHttpSession = MockHttpSession(),
    ): JsonNode {
        val (verifier, url) = authorizeRequest()
        mvc.get(url) {
            this.session = session
            accept = MediaType.TEXT_HTML
            userAgent?.let { header("User-Agent", it) }
        }
        val next =
            mvc
                .post("/login") {
                    this.session = session
                    with(csrf())
                    param("username", email)
                    param("password", PASSWORD)
                }.andReturn()
                .response.redirectedUrl!!
        val redirect =
            mvc
                .get(next) {
                    this.session = session
                    accept = MediaType.TEXT_HTML
                    userAgent?.let { header("User-Agent", it) }
                }.andReturn()
                .response.redirectedUrl!!
        return exchange(redirect, verifier)
    }

    /** Single sign-on: a new BFF sign-in riding on the identity browser [session] that already signed in (no password asked). */
    protected fun ssoTokens(session: MockHttpSession): JsonNode {
        val (verifier, url) = authorizeRequest()
        val redirect =
            mvc
                .get(url) {
                    this.session = session
                    accept = MediaType.TEXT_HTML
                }.andReturn()
                .response.redirectedUrl!!
        return exchange(redirect, verifier)
    }

    /** A PKCE verifier and the BFF's authorize address with its challenge. */
    private fun authorizeRequest(): Pair<String, String> {
        val verifier =
            Base64.getUrlEncoder().withoutPadding().encodeToString(UUID.randomUUID().toString().toByteArray()) + "-pad-to-43-chars"
        val challenge =
            Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        val url =
            UriComponentsBuilder
                .fromPath("/oauth2/authorize")
                .queryParam("response_type", "code")
                .queryParam("client_id", props.clients.bff.id)
                .queryParam(
                    "redirect_uri",
                    props.clients.bff.redirectUris
                        .first(),
                ).queryParam("scope", "openid")
                .queryParam("state", "s")
                .queryParam("code_challenge", challenge)
                .queryParam("code_challenge_method", "S256")
                .build()
                .toUriString()
        return verifier to url
    }

    /** Redeems the code of [redirect] at the token endpoint as the BFF; returns the token response. */
    private fun exchange(
        redirect: String,
        verifier: String,
    ): JsonNode {
        val code =
            UriComponentsBuilder
                .fromUriString(redirect)
                .build()
                .queryParams
                .getFirst("code")!!
        val body =
            mvc
                .post("/oauth2/token") {
                    with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
                    param("grant_type", "authorization_code")
                    param("code", code)
                    param(
                        "redirect_uri",
                        props.clients.bff.redirectUris
                            .first(),
                    )
                    param("code_verifier", verifier)
                }.andReturn()
                .response.contentAsString
        return json.readTree(body)
    }

    /** Presents a refresh token at the token endpoint as the BFF; returns the raw result. */
    protected fun refresh(refreshToken: String): ResultActionsDsl =
        mvc.post("/oauth2/token") {
            with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
            param("grant_type", "refresh_token")
            param("refresh_token", refreshToken)
        }

    /**
     * A session of [userId] in the authorization store whose sign-in was [authenticatedAt] (default: now on the test clock),
     * as a code handed out by the authorize endpoint leaves it; returns its id, the `sid` of the person's tokens (G17).
     */
    protected fun sessionOf(
        userId: UUID,
        authenticatedAt: java.time.Instant? = clock.instant(),
    ): String {
        val id = UUID.randomUUID().toString()
        val now = java.time.OffsetDateTime.ofInstant(clock.instant(), java.time.ZoneOffset.UTC)
        jdbc
            .sql(
                "insert into oauth2_authorization (id, registered_client_id, principal_name, authorization_grant_type, " +
                    "access_token_value) values (?, 'test-client', ?, 'authorization_code', ?)",
            ).params(id, userId.toString(), "test-access-$id")
            .update()
        jdbc
            .sql("insert into authorization_session (authorization_id, created_at, last_seen_at, authenticated_at) values (?, ?, ?, ?)")
            .params(id, now, now, authenticatedAt?.let { java.time.OffsetDateTime.ofInstant(it, java.time.ZoneOffset.UTC) })
            .update()
        return id
    }

    protected fun userId(email: String): UUID =
        jdbc
            .sql("select id from app_user where email = ?")
            .param(email)
            .query(UUID::class.java)
            .single()
}
