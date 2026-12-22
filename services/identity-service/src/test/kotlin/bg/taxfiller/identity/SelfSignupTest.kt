package bg.taxfiller.identity

import bg.taxfiller.identity.event.OutboxSelfSignupEventRecorder
import bg.taxfiller.identity.event.PortalAccessListener
import bg.taxfiller.identity.repository.PortalContactRepository
import bg.taxfiller.identity.service.FirmJoinNotifier
import bg.taxfiller.identity.service.SelfSignupReadService
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.security.Role
import com.fasterxml.jackson.core.type.TypeReference
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** Captures the `firm_join_existing` e-mails (AF56) instead of putting them in the outbox. */
class CapturingFirmJoinNotifier : FirmJoinNotifier {
    data class Sent(
        val userId: UUID,
        val email: String,
        val firmId: UUID,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun requestJoin(
        userId: UUID,
        email: String,
        firmId: UUID,
    ) {
        sent.add(Sent(userId, email, firmId))
    }

    fun to(email: String): List<Sent> = sent.filter { it.email == email }
}

@TestConfiguration
class SelfSignupTestBeans {
    @Bean
    @Primary
    fun capturingFirmJoinNotifier(): CapturingFirmJoinNotifier = CapturingFirmJoinNotifier()
}

/** Shared requests of the self sign-up tests (AF56). Synthetic data only. */
abstract class SelfSignupTestBase : FirmTestBase() {
    protected fun signUp(
        email: String,
        firm: String?,
        clientIp: String? = null,
        extra: Map<String, Any?> = emptyMap(),
    ): ResultActionsDsl =
        mvc.post("/v1/users") {
            contentType = MediaType.APPLICATION_JSON
            clientIp?.let { header("X-Client-Ip", it) }
            val origin = firm?.let { mapOf("kind" to "firm_page", "firmId" to it, "pageVersion" to PAGE_VERSION, "slug" to SLUG) }
            val fields =
                mapOf(
                    "email" to email,
                    "password" to PASSWORD,
                    "acceptTerms" to true,
                    "channel" to "web",
                    "origin" to origin,
                    "displayName" to NAME,
                    "newsConsent" to true,
                )
            content = json.writeValueAsString(fields + extra)
        }

    protected fun verify(email: String) =
        mvc.post("/v1/users/verify") {
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("token" to notifier.tokenFor(email)))
        }

    protected fun selfJoin(
        id: UUID,
        firm: String,
    ): ResultActionsDsl =
        mvc.post("/v1/firm-self-joins") {
            with(self(id))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("firmId" to firm, "pageVersion" to PAGE_VERSION, "newsConsent" to false))
        }

    protected fun practiceToken(): String {
        val client = props.clients.practiceService
        val answer =
            mvc
                .post("/oauth2/token") {
                    with(httpBasic(client.id, client.secret!!))
                    param("grant_type", "client_credentials")
                    param("scope", "signups:read")
                }.andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        return json.readTree(answer)["access_token"].asText()
    }

    protected fun read(
        signupId: Any,
        token: String = practiceToken(),
    ): ResultActionsDsl = mvc.get("/v1/internal/self-signups/$signupId") { header("Authorization", "Bearer $token") }

    protected fun origins(userId: UUID): List<Map<String, Any?>> =
        jdbc
            .sql("select * from signup_origin where user_id = ? order by created_at")
            .param(userId)
            .query()
            .listOfRows()

    protected fun accounts(email: String): Int =
        jdbc
            .sql("select count(*) from app_user where email = ?")
            .param(email)
            .query(Int::class.java)
            .single()

    protected fun firmWithOwner(): Pair<Account, String> {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        return owner to createFirm(owner)
    }

    companion object {
        const val PAGE_VERSION = 3
        const val SLUG = "sample-firm"

        // test-quality: synthetic placeholder name, nobody's
        const val NAME = "Placeholder Person"
        const val SUBJECT = OutboxSelfSignupEventRecorder.SUBJECT
    }
}

/**
 * AF56 with `portal.self_signup` on: the origin is kept until verification and then announced with ids only; practice-service
 * reads the sign-up once with its own token; the answer is the same for a new, an unverified and a verified address; sign-ups
 * are limited; a signed-in person joins from the page; practice's active access makes the person a contact and closes the read.
 */
@Import(SelfSignupTestBeans::class)
class SelfSignupTest : SelfSignupTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun flagOn(registry: DynamicPropertyRegistry) {
            registry.add("taxfiller.identity.flags.enabled") { "portal.self_signup" }
        }
    }

    @Autowired lateinit var joinMails: CapturingFirmJoinNotifier

    @Autowired lateinit var listener: PortalAccessListener

    @Autowired lateinit var contacts: PortalContactRepository

    @Autowired lateinit var reads: SelfSignupReadService

    private fun activate(
        firm: String,
        account: UUID,
        access: UUID = UUID.randomUUID(),
        origin: String? = "self_signup",
    ): UUID {
        val change =
            PortalAccessChanged(
                eventId = UUID.randomUUID(),
                occurredAt = clock.instant(),
                firmId = UUID.fromString(firm),
                actorId = null,
                portalAccessId = access,
                clientId = UUID.randomUUID(),
                contactId = UUID.randomUUID(),
                accountId = account.toString(),
                active = true,
                rights = listOf("sign", "pay", "upload", "approve"),
                entityIds = emptyList(),
                status = "active",
            )
        val fields = json.convertValue(change, object : TypeReference<Map<String, Any?>>() {}) + ("origin" to origin)
        listener.onEvent(Event(PracticeEvents.PORTAL_ACCESS_CHANGED, json.writeValueAsBytes(fields), change.eventId.toString(), 1))
        return access
    }

    @Test
    fun `a new address keeps the origin sealed until verified, then the event carries ids only and practice reads it once`() {
        val (_, firm) = firmWithOwner()
        val email = newEmail()
        signUp(email, firm).andExpect {
            status { isAccepted() }
            jsonPath("$.status") { value("verification_sent") }
        }
        val id = userId(email)
        val waiting = origins(id).single()
        waiting["verified_at"] shouldBe null
        waiting["display_name_cipher"] shouldNotBe null
        (waiting["display_name_cipher"] as String) shouldNotContain NAME
        jdbc
            .sql("select purpose from consent_record where user_id = ? order by purpose")
            .param(id)
            .query(String::class.java)
            .list() shouldBe listOf("privacy", "terms")
        outbox(SUBJECT, firm).shouldBeEmpty()

        verify(email).andExpect { status { isNoContent() } }
        val event = outbox(SUBJECT, firm).single()
        event["userId"].asText() shouldBe id.toString()
        event["actorId"].asText() shouldBe id.toString()
        event["pageVersion"].asInt() shouldBe PAGE_VERSION
        event.toString() shouldNotContain email
        event.toString() shouldNotContain NAME
        val signupId = event["signupId"].asText()
        signupId shouldBe waiting["id"].toString()

        read(signupId).andExpect {
            status { isOk() }
            header { string("Cache-Control", "no-store") }
            jsonPath("$.userId") { value(id.toString()) }
            jsonPath("$.firmId") { value(firm) }
            jsonPath("$.email") { value(email) }
            jsonPath("$.displayName") { value(NAME) }
            jsonPath("$.newsConsent") { value(true) }
        }
        // a second verification link use announces nothing more
        verify(email)
        outbox(SUBJECT, firm) shouldHaveSize 1
    }

    @Test
    fun `only practice-service's token with signups read gets the sign-up, unknown ones are 404`() {
        val (_, firm) = firmWithOwner()
        val email = newEmail()
        signUp(email, firm)
        verify(email)
        val signupId = outbox(SUBJECT, firm).single()["signupId"].asText()
        val person = "Bearer ${bffTokens(email)["access_token"].asText()}"
        mvc.get("/v1/internal/self-signups/$signupId") { header("Authorization", person) }.andExpect { status { isForbidden() } }
        val notification =
            json
                .readTree(
                    mvc
                        .post("/oauth2/token") {
                            with(httpBasic(props.clients.notificationService.id, props.clients.notificationService.secret!!))
                            param("grant_type", "client_credentials")
                        }.andReturn()
                        .response.contentAsString,
                )["access_token"]
                .asText()
        read(signupId, notification).andExpect { status { isForbidden() } }
        read(UUID.randomUUID()).andExpect { status { isNotFound() } }
        mvc.get("/v1/internal/self-signups/$signupId").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `a sign-up nobody took up is gone after the read window, and the sweep drops its sealed name`() {
        val (_, firm) = firmWithOwner()
        val email = newEmail()
        signUp(email, firm)
        verify(email)
        val signupId = outbox(SUBJECT, firm).single()["signupId"].asText()
        clock.advance(props.selfSignup.readWindow.minusMinutes(1))
        read(signupId).andExpect { status { isOk() } }
        reads.forgetUnclaimed()
        origins(userId(email)).single()["display_name_cipher"] shouldNotBe null

        clock.advance(Duration.ofMinutes(2))
        read(signupId).andExpect {
            status { isGone() }
            jsonPath("$.code") { value("gone") }
        }
        reads.forgetUnclaimed()
        val row = origins(userId(email)).single()
        row["display_name_cipher"] shouldBe null
        row["news_consent"] shouldBe false
    }

    @Test
    fun `a waiting sign-up is not given out before the address is verified`() {
        val (_, firm) = firmWithOwner()
        val email = newEmail()
        signUp(email, firm)
        val waiting = origins(userId(email)).single()["id"]
        read(waiting!!).andExpect { status { isNotFound() } }
    }

    @Test
    fun `the answer is the same for a verified address, which is not changed and is told to sign in and join`() {
        val (_, firm) = firmWithOwner()
        val (id, email) = createUser()
        val mailsBefore = notifier.sent.count { it.email == email }
        val answer =
            signUp(email, firm)
                .andExpect { status { isAccepted() } }
                .andReturn()
                .response.contentAsString
        val fresh = signUp(newEmail(), firm).andReturn().response.contentAsString
        answer shouldBe fresh
        notifier.sent.count { it.email == email } shouldBe mailsBefore
        origins(id).shouldBeEmpty()
        joinMails
            .to(email)
            .single()
            .firmId
            .toString() shouldBe firm
        // the join mail is limited too: another one within the minute is not sent
        signUp(email, firm).andExpect { status { isAccepted() } }
        joinMails.to(email) shouldHaveSize 1
    }

    @Test
    fun `an unverified address gets the link again and its origin is replaced, not added`() {
        val (_, firm) = firmWithOwner()
        val (_, other) = firmWithOwner()
        val email = newEmail()
        signUp(email, firm)
        clock.advance(Duration.ofMinutes(2))
        signUp(email, other).andExpect { status { isAccepted() } }
        notifier.sent.count { it.email == email } shouldBe 2
        accounts(email) shouldBe 1
        val row = origins(userId(email)).single()
        row["firm_id"].toString() shouldBe other
        verify(email)
        outbox(SUBJECT, firm).shouldBeEmpty()
        outbox(SUBJECT, other) shouldHaveSize 1
    }

    @Test
    fun `a malformed origin is 400 invalid_origin and an unknown firm is dropped silently`() {
        signUp(newEmail(), null, extra = mapOf("origin" to mapOf("kind" to "elsewhere"))).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_origin") }
        }
        signUp(newEmail(), UUID.randomUUID().toString(), extra = mapOf("displayName" to 5)).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_origin") }
        }
        val email = newEmail()
        signUp(email, UUID.randomUUID().toString()).andExpect { status { isAccepted() } }
        accounts(email) shouldBe 1
        origins(userId(email)).shouldBeEmpty()
    }

    @Test
    fun `sign-ups are limited per address and per client address, and over the limit the answer is the same`() {
        val (_, firm) = firmWithOwner()
        val email = newEmail()
        repeat(props.signupLimits.perAddressLimit + 1) {
            signUp(email, firm, clientIp = "192.0.2.10").andExpect {
                status { isAccepted() }
                jsonPath("$.status") { value("verification_sent") }
            }
            clock.advance(Duration.ofMinutes(2))
        }
        // the first made the account, the next ones sent the link again, the one over the limit sent nothing
        notifier.sent.count { it.email == email } shouldBe props.signupLimits.perAddressLimit

        val ip = "192.0.2.20"
        repeat(props.signupLimits.perIpLimit) { signUp(newEmail(), null, clientIp = ip) }
        val over = newEmail()
        signUp(over, firm, clientIp = ip).andExpect {
            status { isAccepted() }
            jsonPath("$.status") { value("verification_sent") }
        }
        accounts(over) shouldBe 0
        // another client address is not held back
        val elsewhere = newEmail()
        signUp(elsewhere, firm, clientIp = "192.0.2.30")
        accounts(elsewhere) shouldBe 1
    }

    @Test
    fun `a signed-in person joins from the page once, a member is refused and an unverified address must verify first`() {
        val (owner, firm) = firmWithOwner()
        val (id, _) = createUser()
        selfJoin(id, firm).andExpect {
            status { isAccepted() }
            jsonPath("$.status") { value("pending") }
        }
        val event = outbox(SUBJECT, firm).single()
        event["userId"].asText() shouldBe id.toString()
        val joined = body(read(event["signupId"].asText()).andExpect { status { isOk() } })
        (joined["displayName"] == null || joined["displayName"].isNull) shouldBe true
        joined["newsConsent"].asBoolean() shouldBe false
        // asked again while practice-service has not answered: nothing new
        selfJoin(id, firm).andExpect { status { isAccepted() } }
        outbox(SUBJECT, firm) shouldHaveSize 1

        selfJoin(owner.id, firm).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("already_member") }
        }
        val unverified = newEmail()
        signUp(unverified, null)
        selfJoin(userId(unverified), firm).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("email_not_verified") }
        }
        selfJoin(id, UUID.randomUUID().toString()).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("firm_not_found") }
        }
    }

    @Test
    fun `practice's active self sign-up access makes the person a contact and the sign-up is then gone`() {
        val (_, firm) = firmWithOwner()
        val email = newEmail()
        signUp(email, firm)
        verify(email)
        val id = userId(email)
        val signupId = outbox(SUBJECT, firm).single()["signupId"].asText()
        contacts.isContact(id, UUID.fromString(firm)) shouldBe false

        val access = activate(firm, id)
        val row = origins(id).single()
        row["joined_at"] shouldNotBe null
        row["portal_access_id"].toString() shouldBe access.toString()
        contacts.isContact(id, UUID.fromString(firm)) shouldBe true
        read(signupId).andExpect {
            status { isGone() }
            jsonPath("$.code") { value("gone") }
        }
        // the same access without the self sign-up origin (an invitation) would need an accepted invitation
        val (other, _) = createUser()
        activate(firm, other, origin = null)
        contacts.isContact(other, UUID.fromString(firm)) shouldBe false
    }
}

/** AF56 with `portal.self_signup` off (the default): the fields are ignored, the routes are 404, nothing is limited. */
@Import(SelfSignupTestBeans::class)
class SelfSignupFlagOffTest : SelfSignupTestBase() {
    @Autowired lateinit var joinMails: CapturingFirmJoinNotifier

    @Test
    fun `the origin is ignored even malformed, a verified address gets no join mail and the routes answer 404`() {
        val (owner, firm) = firmWithOwner()
        val email = newEmail()
        signUp(email, firm).andExpect { status { isAccepted() } }
        signUp(newEmail(), null, extra = mapOf("origin" to "not an object")).andExpect { status { isAccepted() } }
        origins(userId(email)).shouldBeEmpty()
        verify(email)
        outbox(SUBJECT, firm).shouldBeEmpty()
        signUp(owner.email, firm).andExpect { status { isAccepted() } }
        joinMails.to(owner.email).shouldBeEmpty()

        val (id, _) = createUser()
        selfJoin(id, firm).andExpect { status { isNotFound() } }
        read(UUID.randomUUID()).andExpect { status { isNotFound() } }
    }

    @Test
    fun `sign-ups are not limited while the flag is off`() {
        val email = newEmail()
        repeat(props.signupLimits.perAddressLimit + 1) {
            signUp(email, null, clientIp = "192.0.2.40").andExpect { status { isAccepted() } }
            clock.advance(Duration.ofMinutes(2))
        }
        notifier.sent.count { it.email == email } shouldBe props.signupLimits.perAddressLimit + 1
    }
}
