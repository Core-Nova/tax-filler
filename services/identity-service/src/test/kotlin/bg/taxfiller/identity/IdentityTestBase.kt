package bg.taxfiller.identity

import bg.taxfiller.identity.repository.AccountTierRepository
import bg.taxfiller.identity.repository.WorkspaceRepository
import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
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
    ): JsonNode {
        val verifier =
            Base64.getUrlEncoder().withoutPadding().encodeToString(UUID.randomUUID().toString().toByteArray()) + "-pad-to-43-chars"
        val challenge =
            Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        val redirectUri =
            props.clients.bff.redirectUris
                .first()
        val url =
            UriComponentsBuilder
                .fromPath("/oauth2/authorize")
                .queryParam("response_type", "code")
                .queryParam("client_id", props.clients.bff.id)
                .queryParam("redirect_uri", redirectUri)
                .queryParam("scope", "openid")
                .queryParam("state", "s")
                .queryParam("code_challenge", challenge)
                .queryParam("code_challenge_method", "S256")
                .build()
                .toUriString()
        val session = MockHttpSession()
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
                    param("redirect_uri", redirectUri)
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

    protected fun userId(email: String): UUID =
        jdbc
            .sql("select id from app_user where email = ?")
            .param(email)
            .query(UUID::class.java)
            .single()
}
