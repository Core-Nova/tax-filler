package bg.taxfiller.identity

import bg.taxfiller.identity.event.PortalAccessListener
import bg.taxfiller.identity.model.FirmClientGrantRequest
import bg.taxfiller.identity.service.FirmClientGrantService
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.time.Instant
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors

/** Shared set-up of the firm client grant tests (AF57): a firm, a portal contact of it and the request. Synthetic data only. */
abstract class FirmClientGrantTestBase : FirmTestBase() {
    @Autowired lateinit var portalInvitesSent: CapturingPortalInvitationNotifier

    @Autowired lateinit var listener: PortalAccessListener

    protected fun give(
        caller: RequestPostProcessor,
        firm: String,
        year: Int = YEAR,
        scopes: List<String> = SCOPES,
    ): ResultActionsDsl =
        mvc.post("/v1/delegations/firm") {
            with(caller)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("firmId" to firm, "taxYear" to year, "country" to "bg", "scopes" to scopes))
        }

    /** A firm with its partner and a person who is an active portal contact of it (invited, accepted, activated). */
    protected fun firmAndContact(): Triple<Account, String, Account> {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val contact = accountWithSecondFactor()
        val access = UUID.randomUUID()
        mvc
            .post("/v1/contact-invites") {
                with(member(partner.id, firm, "partner"))
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("portalAccessId" to access, "email" to contact.email))
            }.andExpect { status { isCreated() } }
        mvc
            .post("/v1/contact-invites/accept") {
                with(self(contact.id))
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("code" to portalInvitesSent.codeFor(contact.email)))
            }.andExpect { status { isCreated() } }
        val change =
            PortalAccessChanged(
                eventId = UUID.randomUUID(),
                occurredAt = clock.instant(),
                firmId = UUID.fromString(firm),
                actorId = null,
                portalAccessId = access,
                clientId = UUID.randomUUID(),
                contactId = UUID.randomUUID(),
                accountId = contact.id.toString(),
                active = true,
                rights = listOf("approve"),
                entityIds = emptyList(),
                status = "active",
            )
        listener.onEvent(Event(PracticeEvents.PORTAL_ACCESS_CHANGED, json.writeValueAsBytes(change), change.eventId.toString(), 1))
        return Triple(partner, firm, contact)
    }

    protected fun grantEvents(
        subject: String,
        client: UUID,
    ): List<JsonNode> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload->>'clientUserId' = ?")
            .params(subject, client.toString())
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    companion object {
        const val YEAR = 2026
        val SCOPES = listOf("case:read", "documents:read", "filing:prepare")
    }
}

/**
 * AF57 with `portal.questionnaire` on: a portal contact gives the firm a grant for her return in person, once; it is the
 * grant filing-service's check finds in her `GET /v1/delegations`, she ends it there; nobody else may make it.
 */
class FirmClientGrantTest : FirmClientGrantTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun flagOn(registry: DynamicPropertyRegistry) {
            registry.add("taxfiller.identity.flags.enabled") { "portal.questionnaire" }
        }
    }

    @Autowired lateinit var service: FirmClientGrantService

    @Test
    fun `a contact gives the firm a grant filing-service accepts, again is the same grant, and she withdraws it`() {
        val (partner, firm, contact) = firmAndContact()
        val created = body(give(self(contact.id), firm).andExpect { status { isCreated() } })
        created["granteeKind"].asText() shouldBe "firm"
        created["firmId"].asText() shouldBe firm
        created["clientUserId"].asText() shouldBe contact.id.toString()
        created["accountantUserId"].asText() shouldBe partner.id.toString()
        created["status"].asText() shouldBe "active"
        created["countries"].map { it.asText() } shouldBe listOf("BG")
        created["taxYears"].map { it.asInt() } shouldBe listOf(YEAR)
        grantEvents("identity.grant.created.v1", contact.id).single()["granteeKind"].asText() shouldBe "firm"

        // what filing-service's IdentityFirmGrants reads with her token
        val given = body(mvc.get("/v1/delegations") { with(self(contact.id)) }.andExpect { status { isOk() } })["given"]
        val live = given.single()
        live["id"].asText() shouldBe created["id"].asText()
        Instant.parse(live["expiresAt"].asText()).isAfter(clock.instant()) shouldBe true

        // the same request, or one asking less, is answered with the live grant and writes nothing
        val again = body(give(self(contact.id), firm, scopes = listOf("case:read")).andExpect { status { isOk() } })
        again["id"].asText() shouldBe created["id"].asText()
        grantEvents("identity.grant.created.v1", contact.id) shouldHaveSize 1
        // another year is another grant
        give(self(contact.id), firm, year = YEAR + 1).andExpect { status { isCreated() } }

        mvc.delete("/v1/delegations/${created["id"].asText()}") { with(self(contact.id)) }.andExpect { status { isNoContent() } }
        grantEvents("identity.grant.revoked.v1", contact.id) shouldHaveSize 1
        val after = body(mvc.get("/v1/delegations") { with(self(contact.id)) })["given"]
        after.first { it["id"].asText() == created["id"].asText() }["status"].asText() shouldBe "revoked"
        // after the withdrawal a new request makes a new grant
        val renewed = body(give(self(contact.id), firm).andExpect { status { isCreated() } })
        (renewed["id"].asText() == created["id"].asText()) shouldBe false
    }

    @Test
    fun `the partner the grant names deletes their account and the firm's grant stays live, announced as nothing`() {
        val (partner, firm, contact) = firmAndContact()
        val grant = body(give(self(contact.id), firm).andExpect { status { isCreated() } })
        grant["accountantUserId"].asText() shouldBe partner.id.toString()
        val (second, secondEmail) = createUser(Role.ACCOUNTANT)
        join(partner, firm, second, secondEmail, "partner")

        mvc
            .delete("/v1/users/me") {
                with(self(partner.id))
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }.andExpect { status { isAccepted() } }

        val given = body(mvc.get("/v1/delegations") { with(self(contact.id)) })["given"]
        given.single()["status"].asText() shouldBe "active"
        grantEvents("identity.grant.revoked.v1", contact.id).shouldBeEmpty()
        // the client's own deletion still ends what she gave
        mvc
            .delete("/v1/users/me") {
                with(self(contact.id))
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }.andExpect { status { isAccepted() } }
        grantEvents("identity.grant.revoked.v1", contact.id) shouldHaveSize 1
    }

    @Test
    fun `two requests at once make one grant`() {
        val (_, firm, contact) = firmAndContact()
        val request = FirmClientGrantRequest(UUID.fromString(firm), YEAR, "BG", SCOPES.toSet(), null)
        val start = CountDownLatch(1)
        val pool = Executors.newFixedThreadPool(2)
        val task =
            Callable {
                start.await()
                service.give(contact.id, request)
            }
        val futures = listOf(pool.submit(task), pool.submit(task))
        start.countDown()
        val outcomes = futures.map { it.get() }
        pool.shutdown()
        outcomes.count { it.created } shouldBe 1
        outcomes.map { it.grant.id }.toSet() shouldHaveSize 1
        grantEvents("identity.grant.created.v1", contact.id) shouldHaveSize 1
    }

    @Test
    fun `the contact token of the portal works too`() {
        val (_, firm, contact) = firmAndContact()
        val token = "Bearer ${signIn(contact)["access_token"].asText()}"
        mvc
            .post("/v1/delegations/firm") {
                header("Authorization", token)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("firmId" to firm, "taxYear" to YEAR, "country" to "BG", "scopes" to SCOPES))
            }.andExpect { status { isCreated() } }
    }

    @Test
    fun `someone who is not a contact of the firm, a member of it and a delegated token are refused`() {
        val (partner, firm, contact) = firmAndContact()
        val (stranger, _) = createUser()
        give(self(stranger), firm).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("not_a_contact") }
        }
        give(self(partner.id), firm).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("not_a_contact") }
        }
        val (_, otherFirm, _) = firmAndContact()
        give(self(contact.id), otherFirm).andExpect { status { isForbidden() } }
        val delegated =
            jwt().jwt {
                it
                    .subject(contact.id.toString())
                    .claim("roles", listOf("TAX_USER"))
                    .claim("amr", listOf("pwd", "otp", "mfa"))
                    .claim("azp", "taxfiller-bff")
                    .claim("act", mapOf("sub" to partner.id.toString()))
                    .claim("delegation_id", UUID.randomUUID().toString())
            }
        give(delegated, firm).andExpect { status { isForbidden() } }
        grantEvents("identity.grant.created.v1", contact.id).shouldBeEmpty()
    }

    @Test
    fun `terms outside what a grant may hold are refused`() {
        val (_, firm, contact) = firmAndContact()
        give(self(contact.id), firm, scopes = listOf("audit:read")).andExpect { jsonPath("$.code") { value("scope_not_delegable") } }
        give(self(contact.id), firm, year = 1999).andExpect { jsonPath("$.code") { value("tax_years_invalid") } }
        mvc
            .post("/v1/delegations/firm") {
                with(self(contact.id))
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("firmId" to firm, "taxYear" to YEAR, "country" to "XX", "scopes" to SCOPES))
            }.andExpect { jsonPath("$.code") { value("countries_invalid") } }
        mvc
            .post("/v1/delegations/firm") {
                with(self(contact.id))
                contentType = MediaType.APPLICATION_JSON
                content =
                    json.writeValueAsString(
                        mapOf("firmId" to firm, "taxYear" to YEAR, "country" to "BG", "scopes" to SCOPES, "lastDay" to "2001-01-01"),
                    )
            }.andExpect { jsonPath("$.code") { value("grant_end_out_of_range") } }
    }
}

/** AF57 with `portal.questionnaire` off (the default): the route is 404 and nothing is made. */
class FirmClientGrantFlagOffTest : FirmClientGrantTestBase() {
    @Test
    fun `the route answers 404 for a contact`() {
        val (_, firm, contact) = firmAndContact()
        give(self(contact.id), firm).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("not_found") }
        }
        grantEvents("identity.grant.created.v1", contact.id).shouldBeEmpty()
    }
}
