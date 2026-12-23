package bg.taxfiller.identity

import bg.taxfiller.identity.config.ClientsConfig
import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.security.Role
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import io.kotest.assertions.throwables.shouldNotThrowAny
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

/**
 * The address of one account for notification-service: only its own machine token is answered, and an account that cannot
 * be written to looks the same whatever the reason. Tokens come from the real token endpoint where one can be had.
 */
class ContactPointsTest : IdentityTestBase() {
    @Autowired lateinit var encoder: PasswordEncoder

    private fun path(id: Any) = "/v1/internal/accounts/$id/contact-points"

    private fun tokenRequest(
        client: IdentityProperties.Client,
        scope: String? = null,
    ): ResultActionsDsl =
        mvc.post("/oauth2/token") {
            with(httpBasic(client.id, client.secret!!))
            param("grant_type", "client_credentials")
            scope?.let { param("scope", it) }
        }

    private fun machineToken(
        client: IdentityProperties.Client,
        scope: String? = null,
    ): String =
        json
            .readTree(
                tokenRequest(client, scope)
                    .andExpect { status { isOk() } }
                    .andReturn()
                    .response.contentAsString,
            )["access_token"]
            .asText()

    private fun lookup(
        id: Any,
        // asked for as notification-service asks: with the scope named
        token: String = machineToken(props.clients.notificationService, "contact-points:read"),
    ): ResultActionsDsl = mvc.get(path(id)) { header("Authorization", "Bearer $token") }

    private fun body(result: ResultActionsDsl): String =
        result
            .andExpect { status { isOk() } }
            .andReturn()
            .response.contentAsString

    /** P06: `@ServiceCall` refuses anything but a machine token before the service runs. */
    private fun ResultActionsDsl.refused(code: String = "service_token_required") =
        andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value(code) }
        }

    /** A machine token of [client] for [audience] with [scope], made without the token endpoint. */
    private fun forged(
        client: String,
        audience: String,
        scope: String,
    ) = jwt().jwt {
        it
            .subject(client)
            .claim("azp", client)
            .claim("roles", emptyList<String>())
            .claim("scope", scope)
            .audience(listOf(audience))
    }

    @Test
    fun `notification-service gets the verified address and nothing else`() {
        val (id, email) = createUser(Role.ACCOUNTANT)
        val answer = lookup(id).andExpect { header { string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")) } }
        // no phone number: the account has none (AF21; PhoneNumberTest covers a verified one)
        json.readTree(body(answer)) shouldBe json.readTree("""{"email":"$email","phone":null}""")
    }

    @Test
    fun `an account that cannot be written to gives one and the same answer, whatever the reason`() {
        val unverified = newEmail()
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("email" to unverified, "password" to PASSWORD))
        }
        val (locked, _) = createUser()
        jdbc.sql("update app_user set status = 'locked' where id = ?").param(locked).update()
        val (deleted, deletedEmail) = createUser()
        val own = bffTokens(deletedEmail)["access_token"].asText()
        mvc
            .delete("/v1/users/me") {
                header("Authorization", "Bearer $own")
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }.andExpect { status { isAccepted() } }

        listOf(userId(unverified), locked, deleted, UUID.randomUUID()).forEach {
            body(lookup(it)) shouldBe """{"email":null,"phone":null}"""
        }
    }

    @Test
    fun `failed sign-ins by someone else do not cut an account off from its notices`() {
        val (id, email) = createUser()
        jdbc
            .sql("update app_user set locked_until = ? where id = ?")
            .params(java.sql.Timestamp.from(clock.instant().plusSeconds(600)), id)
            .update()
        body(lookup(id)) shouldContain email
    }

    @Test
    fun `without a token, or with a sign-in session only, there is no answer`() {
        val (id, _) = createUser()
        mvc.get(path(id)).andExpect { status { isUnauthorized() } }
        lookup(id, "not-a-token").andExpect { status { isUnauthorized() } }
        mvc.get(path(id)) { with(user(id.toString())) }.refused()
    }

    @Test
    fun `a person is refused, also for their own account and whatever their role`() {
        val (id, email) = createUser(Role.ACCOUNTANT)
        lookup(id, bffTokens(email)["access_token"].asText()).refused()
        val admin = UUID.randomUUID().toString()
        mvc
            .get(path(id)) {
                with(
                    jwt().jwt {
                        it
                            .subject(admin)
                            .claim("azp", "taxfiller-admin")
                            .claim("roles", listOf("ADMIN", "SUPPORT"))
                            .claim("amr", listOf("pwd", "otp", "mfa"))
                    },
                )
            }.refused()
        mvc
            .get(path(id)) {
                with(
                    jwt().jwt {
                        it
                            .subject(admin)
                            .claim("azp", "taxfiller-bff")
                            .claim("ws", UUID.randomUUID().toString())
                            .claim("ws_roles", listOf("partner"))
                            .claim("amr", listOf("pwd", "otp", "mfa"))
                    },
                )
            }.refused()
    }

    @Test
    fun `the scope in a token about a person opens nothing`() {
        val (id, _) = createUser()
        val service = props.clients.notificationService.id
        val person = UUID.randomUUID().toString()
        val scope = "contact-points:read"
        mvc.get(path(id)) { with(jwt().jwt { it.subject(person).claim("azp", "taxfiller-bff").claim("scope", scope) }) }.refused()
        mvc
            .get(path(id)) {
                with(
                    jwt().jwt {
                        it
                            .subject(service)
                            .claim("azp", service)
                            .claim("scope", scope)
                            .claim("act", mapOf("sub" to person))
                    },
                )
            }.refused()
        mvc
            .get(path(id)) {
                with(
                    jwt().jwt {
                        it
                            .subject(service)
                            .claim("azp", service)
                            .claim("scope", scope)
                            .claim("roles", listOf("ADMIN"))
                    },
                )
            }.refused()
    }

    @Test
    fun `the machine client of the BFF is refused and cannot ask for the scope`() {
        val (id, _) = createUser()
        // its token names admin-service only (P06), so it is not even a bearer token here
        lookup(id, machineToken(props.clients.bffService)).andExpect { status { isUnauthorized() } }
        mvc.get(path(id)) { with(forged("taxfiller-bff-service", "identity-service", "flags:read")) }.refused("service_scope_required")
        tokenRequest(props.clients.bffService, "contact-points:read").andExpect { status { isBadRequest() } }
    }

    private fun audience(
        client: IdentityProperties.Client,
        scope: String? = null,
    ): List<String> =
        com.nimbusds.jwt.SignedJWT
            .parse(machineToken(client, scope))
            .jwtClaimsSet.audience

    @Test
    fun `a machine token names only the service its scope is for`() {
        audience(props.clients.notificationService, "contact-points:read") shouldBe listOf("identity-service")
        audience(props.clients.notificationService) shouldBe listOf("identity-service")
        audience(props.clients.bffService) shouldBe listOf("admin-service")
        audience(props.clients.filingService, "deadlines:read") shouldBe listOf("tax-engine")
        tokenRequest(props.clients.filingService, "contact-points:read").andExpect { status { isBadRequest() } }
        // V37: and, for marking a paid plan performed, only billing-service (one scope per token)
        audience(props.clients.filingService, "plan-performance:write") shouldBe listOf("billing-service")
        tokenRequest(props.clients.notificationService, "plan-performance:write").andExpect { status { isBadRequest() } }
        // AF14: conversation-service's token names only practice-service
        audience(props.clients.conversationService, "contacts:match") shouldBe listOf("practice-service")
        // AF14a: and, for the attachment filer, only document-service (one scope per token)
        audience(props.clients.conversationService, "files:ingest") shouldBe listOf("document-service")
        tokenRequest(props.clients.conversationService, "deadlines:read").andExpect { status { isBadRequest() } }
        // document-service's flag snapshot reader: admin-service only, as the BFF's
        audience(props.clients.documentService, "flags:read") shouldBe listOf("admin-service")
        audience(props.clients.documentService) shouldBe listOf("admin-service")
        // AF58: filing-service's document rules token names only tax-engine
        audience(props.clients.filingService, "documents:rules") shouldBe listOf("tax-engine")
        // AF56: practice-service reads sign-ups here; AF58: work-service reads filing-service's document list
        audience(props.clients.practiceService, "signups:read") shouldBe listOf("identity-service")
        audience(props.clients.workService, "documents:required") shouldBe listOf("filing-service")
        // AF59: work-service's deadlines token names only tax-engine
        audience(props.clients.workService, "deadlines:read") shouldBe listOf("tax-engine")
        // AF33: work-service's filers token names only practice-service
        audience(props.clients.workService, "filers:read") shouldBe listOf("practice-service")
        // the same claims on a token for the people's audience are refused: no real machine token carries it
        val (id, _) = createUser()
        mvc
            .get(path(id)) { with(forged(props.clients.notificationService.id, props.audience, "contact-points:read")) }
            .refused("service_audience_mismatch")
    }

    @Test
    fun `the client of notification-service holds that one scope`() {
        val client = props.clients.notificationService
        tokenRequest(client, "contact-points:read").andExpect { status { isOk() } }
        tokenRequest(client, "flags:read").andExpect { status { isBadRequest() } }
        tokenRequest(client.copy(secret = "wrong-secret")).andExpect { status { isUnauthorized() } }
        val (_, email) = createUser(Role.ADMIN)
        mvc
            .get("/v1/admin/users?email=$email") { header("Authorization", "Bearer ${machineToken(client)}") }
            .andExpect { status { isForbidden() } }
    }

    @Test
    fun `the client of document-service holds flags read and nothing else`() {
        val client = props.clients.documentService
        client.id shouldBe "taxfiller-document-service"
        // asking for flags:read, and asking for nothing, both give that scope alone, for admin-service alone
        listOf("flags:read", null).forEach { scope ->
            val body =
                json.readTree(
                    tokenRequest(client, scope)
                        .andExpect { status { isOk() } }
                        .andReturn()
                        .response.contentAsString,
                )
            body.has("refresh_token") shouldBe false
            val claims =
                com.nimbusds.jwt.SignedJWT
                    .parse(body["access_token"].asText())
                    .jwtClaimsSet
            // the scope claim is a list or a space-separated string, depending on how it was serialised
            when (val granted = claims.getClaim("scope")) {
                is Collection<*> -> granted.map { it.toString() } shouldBe listOf("flags:read")
                else -> granted.toString() shouldBe "flags:read"
            }
            claims.subject shouldBe "taxfiller-document-service"
            claims.getStringClaim("azp") shouldBe "taxfiller-document-service"
            claims.audience shouldBe listOf("admin-service")
        }
        listOf("contact-points:read", "files:ingest", "documents:read", "deadlines:read").forEach {
            tokenRequest(client, it).andExpect { status { isBadRequest() } }
            tokenRequest(client, "flags:read $it").andExpect { status { isBadRequest() } }
        }
        tokenRequest(client.copy(secret = "wrong-secret")).andExpect { status { isUnauthorized() } }
        // its token names admin-service only, so identity's own endpoints do not take it as a bearer token
        val (id, _) = createUser()
        lookup(id, machineToken(client)).andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `the client of practice-service holds its one scope and nothing else`() {
        val client = props.clients.practiceService
        listOf("signups:read", null).forEach { asked ->
            val claims =
                com.nimbusds.jwt.SignedJWT
                    .parse(machineToken(client, asked))
                    .jwtClaimsSet
            grantedScopes(claims.getClaim("scope")) shouldBe listOf("signups:read")
            claims.subject shouldBe client.id
        }
        listOf("contact-points:read", "flags:read", "documents:rules", "documents:required", "deadlines:read")
            .forEach { tokenRequest(client, it).andExpect { status { isBadRequest() } } }
        // the other machine clients cannot ask for the new scopes
        tokenRequest(props.clients.notificationService, "signups:read").andExpect { status { isBadRequest() } }
        tokenRequest(props.clients.filingService, "documents:required").andExpect { status { isBadRequest() } }
    }

    @Test
    fun `the client of work-service holds documents required, deadlines read and filers read, one per token, and nothing else`() {
        val client = props.clients.workService
        val targets =
            mapOf("documents:required" to "filing-service", "deadlines:read" to "tax-engine", "filers:read" to "practice-service")
        targets.forEach { (scope, target) ->
            val claims =
                com.nimbusds.jwt.SignedJWT
                    .parse(machineToken(client, scope))
                    .jwtClaimsSet
            grantedScopes(claims.getClaim("scope")) shouldBe listOf(scope)
            claims.subject shouldBe client.id
            claims.audience shouldBe listOf(target)
        }
        listOf("contact-points:read", "flags:read", "documents:rules", "signups:read")
            .forEach { tokenRequest(client, it).andExpect { status { isBadRequest() } } }
    }

    /** The scope claim is a list or a space-separated string, depending on how it was serialised. */
    private fun grantedScopes(granted: Any?): List<String> =
        when (granted) {
            is Collection<*> -> granted.map { it.toString() }
            else -> granted.toString().split(" ")
        }

    @Test
    fun `practice-service's and work-service's clients exist only with a secret`() {
        val practice = { secret: String -> props.clients.copy(practiceService = props.clients.practiceService.copy(secret = secret)) }
        val work = { secret: String -> props.clients.copy(workService = props.clients.workService.copy(secret = secret)) }
        listOf(
            Triple("taxfiller-practice-service", "PRACTICE_SERVICE_CLIENT_SECRET", practice),
            Triple("taxfiller-work-service", "WORK_SERVICE_CLIENT_SECRET", work),
        ).forEach { (id, variable, clientsWith) ->
            ClientsConfig(props.copy(clients = clientsWith(""))).registeredClientRepository(encoder).findByClientId(id) shouldBe null
            val refused =
                shouldThrow<IllegalStateException> {
                    ClientsConfig(props.copy(issuer = httpsIssuer, clients = clientsWith("dev-x")))
                        .registeredClientRepository(encoder)
                }
            refused.message shouldContain variable
        }
    }

    private fun documentClient(
        issuer: String,
        secret: String,
    ): org.springframework.security.oauth2.server.authorization.client.RegisteredClient? {
        val clients = props.clients.copy(documentService = props.clients.documentService.copy(secret = secret))
        val repository = ClientsConfig(props.copy(issuer = issuer, clients = clients)).registeredClientRepository(encoder)
        return repository.findByClientId("taxfiller-document-service")
    }

    private val httpsIssuer = "https://id.example.test"

    @Test
    fun `document-service's client exists only with a secret, and not with the development one behind https`() {
        documentClient("http://localhost:8081", "") shouldBe null
        documentClient(httpsIssuer, "") shouldBe null
        documentClient("http://localhost:8081", "dev-document-service-secret") shouldNotBe null
        val refused = shouldThrow<IllegalStateException> { documentClient(httpsIssuer, "dev-document-service-secret") }
        refused.message shouldContain "DOCUMENT_SERVICE_CLIENT_SECRET"
        documentClient(httpsIssuer, "another-secret")!!.scopes shouldBe setOf("flags:read")
    }

    @Test
    fun `there is no list, search or bulk form`() {
        val (id, email) = createUser()
        val bearer = "Bearer ${machineToken(props.clients.notificationService)}"
        // no handler at all (identity answers a path it does not know with an error page of its own, never with data)
        listOf("/v1/internal/accounts", "/v1/internal/accounts?email=$email", "/v1/internal/accounts/contact-points").forEach {
            val response = mvc.get(it) { header("Authorization", bearer) }.andReturn().response
            (response.status >= 400) shouldBe true
            response.contentAsString shouldNotContain email
        }
        listOf(path("$id,$id"), path(email)).forEach { url ->
            mvc.get(url) { header("Authorization", bearer) }.andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("user_not_found") }
            }
        }
    }

    @Test
    fun `no address reaches the logs, answered or refused`() {
        val (id, email) = createUser()
        val root = LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME) as Logger
        val lines = ListAppender<ILoggingEvent>().also { it.start() }
        root.addAppender(lines)
        try {
            body(lookup(id)) shouldContain email
            mvc.get(path(id)) { with(forged("taxfiller-bff-service", "identity-service", "flags:read")) }.refused("service_scope_required")
        } finally {
            root.detachAppender(lines)
        }
        val text = lines.list.joinToString("\n") { it.formattedMessage + (it.throwableProxy?.message ?: "") }
        text shouldContain "service call refused client=taxfiller-bff-service code=service_scope_required"
        text shouldNotContain email
    }

    private fun startWith(
        issuer: String,
        secret: String,
    ) {
        val own =
            props.clients.copy(
                notificationService = props.clients.notificationService.copy(secret = secret),
                filingService = props.clients.filingService.copy(secret = "filing-secret-of-this-test"),
                conversationService = props.clients.conversationService.copy(secret = "conversation-secret-of-this-test"),
            )
        ClientsConfig(props.copy(issuer = issuer, clients = own)).registeredClientRepository(encoder) shouldNotBe null
    }

    @Test
    fun `behind https the development secret and an empty one stop the start`() {
        val development = "dev-notification-service-secret"
        shouldThrow<IllegalStateException> { startWith("https://id.example.test", development) }.message shouldContain
            "NOTIFICATION_SERVICE_CLIENT_SECRET"
        shouldThrow<IllegalArgumentException> { startWith("https://id.example.test", "") }
        shouldNotThrowAny { startWith("https://id.example.test", "another-secret") }
        shouldNotThrowAny { startWith("http://localhost:8081", development) }
    }
}
