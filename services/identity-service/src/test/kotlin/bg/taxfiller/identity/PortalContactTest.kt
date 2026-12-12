package bg.taxfiller.identity

import bg.taxfiller.identity.event.PortalAccessListener
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.security.Role
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Portal contacts: the invitation and its acceptance, and the contact token, which needs both that and an active access. */
class PortalContactTest : FirmTestBase() {
    @Autowired lateinit var portalInvitesSent: CapturingPortalInvitationNotifier

    @Autowired lateinit var listener: PortalAccessListener

    private fun invitePortal(
        caller: RequestPostProcessor,
        access: UUID,
        email: String,
    ): ResultActionsDsl =
        mvc.post("/v1/contact-invites") {
            with(caller)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("portalAccessId" to access, "email" to email))
        }

    private fun acceptPortal(
        id: UUID,
        code: String,
    ): ResultActionsDsl =
        mvc.post("/v1/contact-invites/accept") {
            with(self(id))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("code" to code))
        }

    /** What practice-service announces after a change of the access. */
    private fun announce(
        firm: String,
        access: UUID,
        account: UUID?,
        status: String,
        at: Instant = clock.instant(),
    ) {
        val change =
            PortalAccessChanged(
                eventId = UUID.randomUUID(),
                occurredAt = at,
                firmId = UUID.fromString(firm),
                actorId = null,
                portalAccessId = access,
                clientId = UUID.randomUUID(),
                contactId = UUID.randomUUID(),
                accountId = account?.toString(),
                active = status == "active",
                rights = listOf("upload"),
                entityIds = emptyList(),
                status = status,
            )
        listener.onEvent(Event(PracticeEvents.PORTAL_ACCESS_CHANGED, json.writeValueAsBytes(change), change.eventId.toString(), 1))
    }

    /** Invites, accepts and lets practice activate the access; returns the access id. */
    private fun makeContact(
        partner: Account,
        firm: String,
        contact: Account,
    ): UUID {
        val access = UUID.randomUUID()
        invitePortal(member(partner.id, firm, "partner"), access, contact.email).andExpect { status { isCreated() } }
        acceptPortal(contact.id, portalInvitesSent.codeFor(contact.email)).andExpect { status { isCreated() } }
        announce(firm, access, contact.id, "active")
        return access
    }

    private fun claimsIn(tokens: com.fasterxml.jackson.databind.JsonNode): JWTClaimsSet =
        SignedJWT.parse(tokens["access_token"].asText()).jwtClaimsSet

    private fun firmsOf(id: UUID) = body(mvc.get("/v1/users/me/firms") { with(self(id)) }.andExpect { status { isOk() } })["items"]

    private fun switchTo(
        id: UUID,
        firm: String,
    ) = mvc.post("/v1/users/me/active-firm") {
        with(self(id))
        contentType = MediaType.APPLICATION_JSON
        content = json.writeValueAsString(mapOf("firmId" to firm))
    }

    private fun refused(result: ResultActionsDsl) =
        result.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("invitation_not_found") }
        }

    @Test
    fun `an accepted and activated contact gets a contact token, and a removed access ends it at the next refresh`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val contact = accountWithSecondFactor()
        val access = makeContact(partner, firm, contact)

        val tokens = signIn(contact)
        val claims = claimsIn(tokens)
        claims.getStringClaim("ws") shouldBe firm
        claims.getStringListClaim("ws_roles") shouldContainExactly listOf("contact")
        val mine = firmsOf(contact.id).single()
        mine["firmId"].asText() shouldBe firm
        mine["roles"].map { it.asText() } shouldContainExactly listOf("contact")
        mine["active"].asBoolean() shouldBe true

        clock.advance(Duration.ofSeconds(1))
        announce(firm, access, contact.id, "removed")
        val refreshed = claimsIn(body(refresh(tokens["refresh_token"].asText()).andExpect { status { isOk() } }))
        refreshed.getClaim("ws") shouldBe null
        refreshed.getClaim("ws_roles") shouldBe null
        firmsOf(contact.id).isEmpty shouldBe true
        switchTo(contact.id, firm).andExpect { status { isNotFound() } }

        announce(firm, access, contact.id, "active", clock.instant().minusSeconds(1))
        claimsIn(signIn(contact)).getClaim("ws") shouldBe null
    }

    @Test
    fun `neither half alone is enough - acceptance without activation, or activation without acceptance`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val waiting = accountWithSecondFactor()
        val access = UUID.randomUUID()
        invitePortal(member(partner.id, firm, "partner"), access, waiting.email).andExpect { status { isCreated() } }
        acceptPortal(waiting.id, portalInvitesSent.codeFor(waiting.email)).andExpect { status { isCreated() } }
        claimsIn(signIn(waiting)).getClaim("ws") shouldBe null

        val bound = accountWithSecondFactor()
        announce(firm, UUID.randomUUID(), bound.id, "active")
        announce(firm, access, bound.id, "active")
        claimsIn(signIn(bound)).getClaim("ws") shouldBe null
        switchTo(bound.id, firm).andExpect { status { isNotFound() } }
    }

    @Test
    fun `another address, an unverified one, a used, an expired and a replaced code are all the same 404`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val (invited, email) = createUser()
        val (other, _) = createUser()
        val caller = member(partner.id, firm, "partner")
        val access = UUID.randomUUID()
        invitePortal(caller, access, email).andExpect { status { isCreated() } }
        val replaced = portalInvitesSent.codeFor(email)
        clock.advance(Duration.ofSeconds(1))
        invitePortal(caller, access, email).andExpect { status { isCreated() } }
        val code = portalInvitesSent.codeFor(email)
        refused(acceptPortal(invited, replaced))
        refused(acceptPortal(invited, "no-such-code"))
        refused(acceptPortal(other, code))
        jdbc.sql("update app_user set email_verified = false where id = ?").param(invited).update()
        refused(acceptPortal(invited, code))
        jdbc.sql("update app_user set email_verified = true where id = ?").param(invited).update()
        acceptPortal(invited, code).andExpect { status { isCreated() } }
        refused(acceptPortal(invited, code))

        val late = UUID.randomUUID()
        invitePortal(caller, late, email).andExpect { status { isCreated() } }
        val now = clock.instant()
        try {
            clock.advance(Duration.ofDays(8))
            refused(acceptPortal(invited, portalInvitesSent.codeFor(email)))
        } finally {
            clock.set(now)
        }
    }

    @Test
    fun `removing the access ends its open invitation, waiting for an answer does not`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val (invited, email) = createUser()
        val access = UUID.randomUUID()
        val caller = member(partner.id, firm, "partner")
        invitePortal(caller, access, email).andExpect { status { isCreated() } }
        clock.advance(Duration.ofSeconds(1))
        announce(firm, access, null, "invited")
        announce(firm, access, null, "removed")
        refused(acceptPortal(invited, portalInvitesSent.codeFor(email)))
    }

    @Test
    fun `the code and the address are stored and announced only as hashes and ids`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val (invited, email) = createUser()
        val access = UUID.randomUUID()
        val answer = invitePortal(member(partner.id, firm, "partner"), access, email).andExpect { status { isCreated() } }
        val code = portalInvitesSent.codeFor(email)
        val sent = portalInvitesSent.sent.last { it.email == email }
        sent.link shouldBe "${props.publicBaseUrl}/portal/invitations/accept?code=$code"
        val row =
            jdbc
                .sql("select row_to_json(i)::text from contact_invitation i where portal_access_id = ?")
                .param(access)
                .query(String::class.java)
                .single()
        listOf(row, answer.andReturn().response.contentAsString).forEach {
            it shouldNotContain code
            it shouldNotContain email
        }
        acceptPortal(invited, code).andExpect { status { isCreated() } }
        val event = outbox("identity.firm.contact_joined.v1", firm).single()
        event.fieldNames().asSequence().toList() shouldContainExactlyInAnyOrder
            listOf("eventId", "occurredAt", "firmId", "actorId", "portalAccessId", "invitationId", "userId")
        event["portalAccessId"].asText() shouldBe access.toString()
        event["userId"].asText() shouldBe invited.toString()
    }

    @Test
    fun `only a member who may write clients invites, for the active firm, and nobody accepts without signing in`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val contact = accountWithSecondFactor()
        val access = UUID.randomUUID()
        val stranger = accountWithSecondFactor(Role.ACCOUNTANT)
        invitePortal(self(contact.id), access, contact.email).andExpect { status { isNotFound() } }
        invitePortal(member(contact.id, firm, "contact"), access, contact.email).andExpect { status { isNotFound() } }
        invitePortal(member(stranger.id, firm, "partner"), access, contact.email).andExpect { status { is4xxClientError() } }
        invitePortal(member(partner.id, firm, "reviewer"), access, "not-an-address").andExpect { status { is4xxClientError() } }
        mvc.post("/v1/contact-invites/accept") { contentType = MediaType.APPLICATION_JSON }.andExpect { status { is4xxClientError() } }
        portalInvitesSent.sent.none { it.email == contact.email } shouldBe true
    }

    @Test
    fun `a contact token is refused on every member endpoint`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val contact = accountWithSecondFactor()
        makeContact(partner, firm, contact)
        val bearer = "Bearer ${signIn(contact)["access_token"].asText()}"
        listOf("/v1/firms/current", "/v1/members", "/v1/invites").forEach { path ->
            mvc.get(path) { header("Authorization", bearer) }.andExpect { status { isNotFound() } }
        }
        mvc
            .post("/v1/invites") {
                header("Authorization", bearer)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("email" to "colleague@example.test", "roles" to listOf("partner")))
            }.andExpect { status { isNotFound() } }
    }

    @Test
    fun `a member of one firm and contact of another switches between them, and the roles never mix`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val ownFirm = createFirm(owner, "Sample Books Ltd")
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val otherFirm = createFirm(partner, "Example Ledger OOD")
        makeContact(partner, otherFirm, owner)

        val tokens = signIn(owner)
        claimsIn(tokens).getStringClaim("ws") shouldBe ownFirm
        claimsIn(tokens).getStringListClaim("ws_roles") shouldContainExactly listOf("partner")
        firmsOf(owner.id).map { it["firmId"].asText() } shouldContainExactlyInAnyOrder listOf(ownFirm, otherFirm)

        switchTo(owner.id, otherFirm).andExpect { status { isNoContent() } }
        val asContact = body(refresh(tokens["refresh_token"].asText()).andExpect { status { isOk() } })
        claimsIn(asContact).getStringClaim("ws") shouldBe otherFirm
        claimsIn(asContact).getStringListClaim("ws_roles") shouldContainExactly listOf("contact")
        switchTo(owner.id, ownFirm).andExpect { status { isNoContent() } }
        val asPartner = body(refresh(asContact["refresh_token"].asText()).andExpect { status { isOk() } })
        claimsIn(asPartner).getStringListClaim("ws_roles") shouldContainExactly listOf("partner")
    }

    @Test
    fun `a member cannot accept a portal invitation of the same firm, and a contact who becomes a member is only that`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val access = UUID.randomUUID()
        invitePortal(member(partner.id, firm, "partner"), access, partner.email).andExpect { status { isCreated() } }
        acceptPortal(partner.id, portalInvitesSent.codeFor(partner.email)).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("already_member") }
        }
        val contact = accountWithSecondFactor()
        makeContact(partner, firm, contact)
        join(partner, firm, contact.id, contact.email, "reception")
        claimsIn(signIn(contact)).getStringListClaim("ws_roles") shouldContainExactly listOf("reception")
        firmsOf(contact.id).single()["roles"].map { it.asText() } shouldContainExactly listOf("reception")
    }
}
