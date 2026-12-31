package bg.taxfiller.identity

import bg.taxfiller.identity.event.ErasureConfirmationListener
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.identity.service.UserSessions
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.security.Role
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpSession
import org.springframework.security.core.userdetails.UserDetailsService
import org.springframework.security.core.userdetails.UsernameNotFoundException
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.util.UriComponentsBuilder
import java.security.MessageDigest
import java.util.Base64
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** M14: an account owner deletes their account; the erasure is announced through the outbox. */
class AccountDeletionTest : IdentityTestBase() {
    @Autowired lateinit var userDetails: UserDetailsService

    @Autowired lateinit var sessions: UserSessions

    @Autowired
    @Qualifier("identityOutboxStore")
    lateinit var outboxStore: OutboxStore

    @Autowired lateinit var transactions: PlatformTransactionManager

    @Autowired lateinit var confirmations: ErasureConfirmationListener

    private val bffRedirect = "http://localhost:8080/api/v1/auth/callback"

    private fun owner(id: UUID) = jwt().jwt { it.subject(id.toString()).claim("roles", listOf("TAX_USER")) }

    private fun deleteMe(
        id: UUID,
        password: String = PASSWORD,
    ): ResultActionsDsl =
        mvc.delete("/v1/users/me") {
            with(owner(id))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("password" to password))
        }

    private fun outboxPayloads(userId: UUID): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where subject = 'user.deleted' and payload->>'userId' = ?")
            .param(userId.toString())
            .query(String::class.java)
            .list()

    private fun count(
        table: String,
        userId: UUID,
    ): Int =
        jdbc
            .sql("select count(*) from $table where user_id = ?")
            .param(userId)
            .query(Int::class.java)
            .single()

    @Test
    fun `the owner deletes the account with the password, and only id and deletion time remain`() {
        val (id, email) = createUser()
        val (other, otherEmail) = createUser()
        jdbc.sql("insert into consent (user_id, kind, version) values (?, 'terms', '1')").param(id).update()
        jdbc
            .sql(
                "insert into consent_record (user_id, purpose, version, decision, channel, decided_at) values (?, 'terms', '1', 'given', 'web', now())",
            ).param(id)
            .update()

        deleteMe(id).andExpect {
            status { isAccepted() }
            jsonPath("$.status") { value("erasure_started") }
            jsonPath("$.deletedAt") { exists() }
        }

        val row =
            jdbc
                .sql("select email, status, password_hash, deleted_at from app_user where id = ?")
                .param(id)
                .query()
                .singleRow()
        row["email"] shouldBe "deleted:$id"
        row["status"] shouldBe "deleted"
        row["password_hash"] shouldBe "!"
        row["deleted_at"] shouldNotBe null
        listOf("one_time_token", "consent", "consent_record", "role_assignment", "user_totp", "recovery_code").forEach {
            count(it, id) shouldBe
                0
        }
        // the address is free again and appears nowhere
        jdbc
            .sql("select count(*) from app_user where lower(email) = lower(?)")
            .param(email)
            .query(Int::class.java)
            .single() shouldBe 0

        val payloads = outboxPayloads(id)
        payloads shouldHaveSize 1
        val event = json.readTree(payloads.single())
        event["userId"].asText() shouldBe id.toString()
        event["eventId"].asText() shouldNotBe null
        event["occurredAt"].asText() shouldNotBe null
        payloads.single() shouldNotContain "@"

        // another account is untouched
        jdbc
            .sql("select status from app_user where id = ?")
            .param(other)
            .query(String::class.java)
            .single() shouldBe "active"
        count("role_assignment", other) shouldBe 1
        userDetails.loadUserByUsername(otherEmail).username shouldBe other.toString()
    }

    @Test
    fun `every table with a user_id column is erased with the account or kept on purpose`() {
        val withUserId =
            jdbc
                .sql("select table_name from information_schema.columns where column_name = 'user_id' and table_schema = ?")
                .param(TestDatabase.schema)
                .query(String::class.java)
                .list()
                .toSet()
        // membership is ended by the firm rules; user_erasure is the record of the erasure itself; browser_session_cutoff (an
        // id and a time) keeps every identity browser session of the deleted account refused
        val keptOnPurpose = setOf("membership", "user_erasure", "browser_session_cutoff")
        (withUserId - keptOnPurpose) shouldBe AccountErasureRepository.DEPENDENT_TABLES.toSet()
    }

    @Test
    fun `a linked Google account goes with the account`() {
        val (id, _) = createUser()
        jdbc
            .sql("insert into external_identity (user_id, provider, subject, linked_at) values (?, 'google', ?, now())")
            .params(id, "sub-${UUID.randomUUID()}")
            .update()
        deleteMe(id).andExpect { status { isAccepted() } }
        count("external_identity", id) shouldBe 0
    }

    @Test
    fun `sign-in after deletion fails and the old token no longer finds the account`() {
        val (id, email) = createUser()
        deleteMe(id).andExpect { status { isAccepted() } }
        assertThrows<UsernameNotFoundException> { userDetails.loadUserByUsername(email) }
        mvc
            .post("/login") {
                with(csrf())
                param("username", email)
                param("password", PASSWORD)
            }.andExpect { redirectedUrl("/login?error") }
        mvc.get("/v1/users/me") { with(owner(id)) }.andExpect { status { isNotFound() } }
    }

    @Test
    fun `a delegate's token, a wrong password and an already deleted account are refused`() {
        val (id, _) = createUser()
        mvc
            .delete("/v1/users/me") {
                with(
                    jwt().jwt {
                        it
                            .subject(id.toString())
                            .claim("act", mapOf("sub" to UUID.randomUUID().toString()))
                            .claim("delegation_id", "grant-1")
                    },
                )
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("owner_in_person_required") }
            }
        deleteMe(id, "not the password at all").andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("wrong_password") }
        }
        jdbc
            .sql("select failed_logins from app_user where id = ?")
            .param(id)
            .query(Int::class.java)
            .single() shouldBe 1
        mvc
            .delete("/v1/users/me") {
                with(owner(id))
                contentType = MediaType.APPLICATION_JSON
                content = "{}"
            }.andExpect { status { isBadRequest() } }
        outboxPayloads(id).shouldBeEmpty()

        deleteMe(id).andExpect { status { isAccepted() } }
        deleteMe(id).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("already_deleted") }
        }
        outboxPayloads(id) shouldHaveSize 1
    }

    @Test
    fun `five wrong passwords lock the confirmation for a while`() {
        val (id, _) = createUser()
        repeat(5) { deleteMe(id, "wrong password $it").andExpect { status { isForbidden() } } }
        deleteMe(id).andExpect {
            status { isTooManyRequests() }
            jsonPath("$.code") { value("too_many_attempts") }
        }
    }

    /**
     * As the BFF calls it: a real access token in the Authorization header, through the whole security filter chain. Every
     * such call authenticates the token, and that success must not clear the count the wrong confirmations build up.
     */
    @Test
    fun `five wrong passwords with a real bearer token lock the confirmation and the account`() {
        val (id, email) = createUser()
        val access = bffTokens(email)["access_token"].asText()
        val deleteWithToken = { password: String ->
            mvc.delete("/v1/users/me") {
                header("Authorization", "Bearer $access")
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to password))
            }
        }
        repeat(5) {
            deleteWithToken("wrong password $it").andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("wrong_password") }
            }
            // another bearer call in between, as the app makes them all the time
            mvc.get("/v1/users/me") { header("Authorization", "Bearer $access") }.andExpect { status { isOk() } }
        }
        deleteWithToken(PASSWORD).andExpect {
            status { isTooManyRequests() }
            jsonPath("$.code") { value("too_many_attempts") }
        }
        jdbc
            .sql("select status from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .single() shouldBe "active"
        // the lock is the account's: the sign-in form refuses the right password too, like any wrong one
        mvc
            .post("/login") {
                with(csrf())
                param("username", email)
                param("password", PASSWORD)
            }.andExpect { redirectedUrl("/login?error") }
    }

    @Test
    fun `deletion ends every session and the refresh token stops working`() {
        val (id, email) = createUser()
        val tokens = signIn(email)
        sessions.list(id) shouldHaveSize 1
        val access = tokens["access_token"].asText()
        val refresh = tokens["refresh_token"]?.asText()

        mvc
            .delete("/v1/users/me") {
                header("Authorization", "Bearer $access")
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }.andExpect { status { isAccepted() } }

        sessions.list(id).shouldBeEmpty()
        refresh shouldNotBe null
        mvc
            .post("/oauth2/token") {
                with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
                param("grant_type", "refresh_token")
                param("refresh_token", refresh!!)
            }.andExpect { status { isBadRequest() } }
    }

    @Test
    fun `the relay publishes user deleted with the row id as message id`() {
        val (id, _) = createUser()
        deleteMe(id).andExpect { status { isAccepted() } }
        val sent = CopyOnWriteArrayList<Triple<String, String, String>>()
        val publisher =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) {
                    sent += Triple(subject, messageId, String(data))
                }
            }
        val tx = TransactionTemplate(transactions)
        val relay =
            OutboxRelay(
                outboxStore,
                publisher,
                bg.taxfiller.identity.config
                    .SpringTransactionRunner(tx),
                clock,
            )
        repeat(40) { relay.runOnce() } // rows of other tests share the schema
        val mine = sent.filter { it.first == "user.deleted" && it.third.contains(id.toString()) }
        mine shouldHaveSize 1
        mine.single().first shouldBe "user.deleted"
        relay.runOnce()
        sent.filter { it.first == "user.deleted" && it.third.contains(id.toString()) } shouldHaveSize 1
    }

    @Test
    fun `support sees which services confirmed, and nobody else does`() {
        val (id, _) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        val (analyst, _) = createUser(Role.ANALYST)
        val staff = { who: UUID, role: Role ->
            jwt().jwt {
                it
                    .subject(
                        who.toString(),
                    ).claim("roles", listOf(role.name, "TAX_USER"))
                    .claim("amr", listOf("pwd", "otp"))
                    .claim("azp", "taxfiller-admin")
            }
        }

        mvc.get("/v1/users/$id/erasure") { with(staff(support, Role.SUPPORT)) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("erasure_not_found") }
        }
        deleteMe(id).andExpect { status { isAccepted() } }
        mvc.get("/v1/users/$id/erasure") { with(staff(analyst, Role.ANALYST)) }.andExpect { status { isForbidden() } }
        mvc.get("/v1/users/$id/erasure") { with(owner(id)) }.andExpect { status { isForbidden() } }
        mvc.get("/v1/users/$id/erasure") { with(staff(support, Role.SUPPORT)) }.andExpect {
            status { isOk() }
            jsonPath("$.complete") { value(false) }
            jsonPath("$.services.length()") { value(6) }
            jsonPath("$.services[0].confirmedAt") { doesNotExist() }
        }
    }

    private fun confirm(
        userId: UUID,
        service: String,
    ) = confirmations.onEvent(
        Event(
            "user.erasure_completed",
            json.writeValueAsBytes(
                mapOf("eventId" to UUID.randomUUID(), "occurredAt" to "2026-11-17T10:00:00Z", "userId" to userId, "service" to service),
            ),
            null,
            1,
        ),
    )

    @Test
    fun `PV15b a confirmation of a newer schema version with unknown fields is recorded like any other`() {
        val (id, _) = createUser()
        deleteMe(id).andExpect { status { isAccepted() } }
        val body = """{"eventId":"${UUID.randomUUID()}","occurredAt":"2026-11-17T10:00:00Z","userId":"$id","service":"filing-service"}"""
        confirmations.onEvent(FutureEvents.newerEvent("user.erasure_completed", body))
        jdbc
            .sql("select count(*) from user_erasure where user_id = ?")
            .param(id)
            .query(Int::class.java)
            .single() shouldBe 1
    }

    @Test
    fun `confirmations are recorded once per service, for deleted accounts and expected services only`() {
        val (id, _) = createUser()
        val (alive, _) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        deleteMe(id).andExpect { status { isAccepted() } }

        confirm(id, "filing-service")
        confirm(id, "filing-service")
        confirm(id, "someone-else")
        confirm(alive, "filing-service")
        confirmations.onEvent(Event("user.erasure_completed", "not json".toByteArray(), null, 1))
        jdbc
            .sql("select count(*) from user_erasure where user_id = ?")
            .param(id)
            .query(Int::class.java)
            .single() shouldBe 1
        jdbc
            .sql("select count(*) from user_erasure where user_id = ?")
            .param(alive)
            .query(Int::class.java)
            .single() shouldBe 0

        val auth =
            jwt().jwt {
                it
                    .subject(
                        support.toString(),
                    ).claim("roles", listOf("SUPPORT", "TAX_USER"))
                    .claim("amr", listOf("otp"))
                    .claim("azp", "taxfiller-admin")
            }
        mvc.get("/v1/users/$id/erasure") { with(auth) }.andExpect {
            jsonPath("$.complete") { value(false) }
            jsonPath("$.services[?(@.service == 'filing-service')].confirmedAt") { value("2026-11-17T10:00:00Z") }
        }
        listOf("submission-service", "document-service", "notification-service").forEach { confirm(id, it) }
        // admin-service (support correspondence, OP08) is expected too: the erasure is not complete without it
        mvc.get("/v1/users/$id/erasure") { with(auth) }.andExpect { jsonPath("$.complete") { value(false) } }
        confirm(id, "admin-service")
        // billing-service (paid plans, V42) confirms only when no refund is owed any more: until then it stays incomplete
        mvc.get("/v1/users/$id/erasure") { with(auth) }.andExpect { jsonPath("$.complete") { value(false) } }
        confirm(id, "billing-service")
        mvc.get("/v1/users/$id/erasure") { with(auth) }.andExpect { jsonPath("$.complete") { value(true) } }
    }

    // --- the browser sign-in through the BFF client, for a real refresh token

    private fun signIn(email: String): com.fasterxml.jackson.databind.JsonNode {
        val verifier =
            Base64.getUrlEncoder().withoutPadding().encodeToString(UUID.randomUUID().toString().toByteArray()) + "-pad-to-43-chars"
        val challenge =
            Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()),
            )
        val url =
            UriComponentsBuilder
                .fromPath("/oauth2/authorize")
                .queryParam("response_type", "code")
                .queryParam("client_id", props.clients.bff.id)
                .queryParam("redirect_uri", bffRedirect)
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
                }.andReturn()
                .response.redirectedUrl!!
        redirect shouldContain "code="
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
                    param("redirect_uri", bffRedirect)
                    param("code_verifier", verifier)
                }.andReturn()
                .response.contentAsString
        return json.readTree(body)
    }
}
