package bg.taxfiller.practice

import bg.taxfiller.contracts.identity.IdentityRestClient
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.practice.client.HttpPortalInvitations
import bg.taxfiller.practice.config.timedRestClient
import bg.taxfiller.practice.model.IdentityUnavailableException
import com.sun.net.httpserver.HttpServer
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.time.Duration
import java.util.UUID

/** The invitation to the client portal: who may send it, which acceptance counts, and how a contact's access ends. */
class PortalInviteTest : PracticeTestBase() {
    private fun accessOf(
        who: Member,
        clientId: String,
        contactId: String,
    ): Answer {
        val body = mapOf("clientId" to clientId, "contactId" to contactId, "rights" to listOf("upload"))
        return create("portal-access", who, body).also { it.status shouldBe 201 }
    }

    private fun mailContact(
        who: Member,
        clientId: String,
        email: String? = "contact-${someone()}@example.test",
    ): Answer {
        val body = mapOf("clientId" to clientId, "name" to "Example Contact", "email" to email, "roles" to emptyList<Any>())
        return create("contacts", who, body).also { it.status shouldBe 201 }
    }

    private fun statusOf(
        access: Answer,
        who: Member,
    ): String = get("portal-access/${access.id}", who).body!!["status"]["key"].asText()

    @Test
    fun `an invitation goes out as the calling member, keeps only its id and can be sent again`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        val contact = mailContact(partner, client.id)
        val access = accessOf(partner, client.id, contact.id)
        invite(access.id, partner, null).status shouldBe 428
        val sent = invite(access.id, partner, access.ifMatch())
        sent.status shouldBe 200
        sent.etag shouldBe "\"2\""
        val asked = portalInvitations.lastFor(access.id)
        asked.email shouldBe contact.body!!["data"]["email"].asText()
        asked.bearerToken shouldBe partner.token
        sent.body!!["data"]["invitationId"].asText() shouldBe asked.invitationId.toString()
        sent.body.toString() shouldNotContain asked.email
        invite(access.id, partner, access.ifMatch()).code shouldBe "record_changed"
        invite(access.id, partner, sent.ifMatch()).status shouldBe 200
        accepted(partner.firm, access.id, asked.invitationId, someone())
        statusOf(access, partner) shouldBe "invited"
    }

    @Test
    fun `an inactive contact, one without an address and an outage of identity-service send nothing`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        val silent = accessOf(partner, client.id, mailContact(partner, client.id, null).id)
        invite(silent.id, partner, silent.ifMatch()).body!!["errors"][0]["field"].asText() shouldBe "email"
        val access = accessOf(partner, client.id, mailContact(partner, client.id).id)
        portalInvitations.down = true
        try {
            invite(access.id, partner, access.ifMatch()).let {
                it.status shouldBe 503
                it.code shouldBe "identity_unavailable"
            }
        } finally {
            portalInvitations.down = false
        }
        get("portal-access/${access.id}", partner).version shouldBe 1
        joinPortal(access, partner, someone()).let { invite(access.id, partner, it.ifMatch()).code shouldBe "transition_not_allowed" }
    }

    @Test
    fun `only a member who may write the client invites`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val access = accessOf(partner, client.id, mailContact(partner, client.id).id)
        invite(access.id, member(firm, "reception"), access.ifMatch()).code shouldBe "permission_missing"
        invite(access.id, partner(newFirm()), access.ifMatch()).status shouldBe 404
        val restricted = mapOf("clientId" to client.id, "leadId" to partner.sub, "restricted" to true)
        create("assignments", partner, restricted).status shouldBe 201
        invite(access.id, accountant(firm), access.ifMatch()).status shouldBe 404
        portalInvitations.asked.none { it.portalAccessId.toString() == access.id } shouldBe true
    }

    @Test
    fun `an acceptance of another firm, another access, another invitation or a withdrawn access changes nothing`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        val access = accessOf(partner, client.id, mailContact(partner, client.id).id)
        val other = accessOf(partner, client.id, mailContact(partner, client.id).id)
        accepted(partner.firm, access.id, UUID.randomUUID(), someone())
        val sent = invite(access.id, partner, access.ifMatch())
        val invitation = portalInvitations.lastFor(access.id).invitationId
        accepted(newFirm(), access.id, invitation, someone())
        accepted(partner.firm, other.id, invitation, someone())
        accepted(partner.firm, access.id, UUID.randomUUID(), someone())
        statusOf(access, partner) shouldBe "invited"
        statusOf(other, partner) shouldBe "invited"
        val removed = move("portal-access/${access.id}", partner, sent.ifMatch(), "removed")
        move("portal-access/${access.id}", partner, removed.ifMatch(), "invited").status shouldBe 200
        accepted(partner.firm, access.id, invitation, someone())
        statusOf(access, partner) shouldBe "invited"
    }

    @Test
    fun `a second delivery or another account changes nothing once the contact joined`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        val access = accessOf(partner, client.id, mailContact(partner, client.id).id)
        val account = someone()
        val joined = joinPortal(access, partner, account)
        val invitation = portalInvitations.lastFor(access.id).invitationId
        accepted(partner.firm, access.id, invitation, someone())
        val after = get("portal-access/${access.id}", partner)
        after.version shouldBe joined.version
        after.body!!["data"]["accountId"].asText() shouldBe account
    }

    @Test
    fun `deactivating or deleting the contact ends their access`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        val contact = mailContact(partner, client.id)
        val access = accessOf(partner, client.id, contact.id)
        joinPortal(access, partner, someone())
        val edited = patch("contacts/${contact.id}", partner, contact.ifMatch(), mapOf("language" to "bg"))
        statusOf(access, partner) shouldBe "active"
        val inactive = move("contacts/${contact.id}", partner, edited.ifMatch(), "inactive")
        statusOf(access, partner) shouldBe "removed"
        move("contacts/${contact.id}", partner, inactive.ifMatch(), "active").status shouldBe 200
        statusOf(access, partner) shouldBe "removed"
        val events = outboxWhere(PracticeEvents.PORTAL_ACCESS_CHANGED, "portalAccessId", access.id)
        events.map { it["status"].asText() } shouldContainExactly listOf("invited", "active", "removed")
        events.last()["active"].asBoolean() shouldBe false

        val leaving = mailContact(partner, client.id)
        val theirs = accessOf(partner, client.id, leaving.id)
        delete("contacts/${leaving.id}", partner, leaving.ifMatch()).status shouldBe 204
        statusOf(theirs, partner) shouldBe "removed"
    }

    @Test
    fun `a contact token is refused on the member endpoints, also for their own client`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        val person = mailContact(partner, client.id)
        val access = accessOf(partner, client.id, person.id)
        val contact = member(partner.firm, "contact")
        val joined = joinPortal(access, partner, contact.sub)
        listOf("clients", "contacts", "portal-access", "entities", "proposals").forEach { get(it, contact).status shouldBe 404 }
        create("clients", contact, mapOf("name" to "Example Family", "kind" to "family")).status shouldBe 404
        val rights = mapOf("rights" to listOf("pay"))
        listOf(
            get("clients/${client.id}", contact),
            get("portal-access/${access.id}", contact),
            invite(access.id, contact, joined.ifMatch()),
            patch("portal-access/${access.id}", contact, joined.ifMatch(), rights),
            move("portal-access/${access.id}", contact, joined.ifMatch(), "removed"),
        ).forEach { it.code shouldBe "permission_missing" }
        get("clients/${newClient(partner).id}", contact).status shouldBe 404
    }

    private fun invitations(url: String) =
        HttpPortalInvitations(IdentityRestClient(timedRestClient(url, Duration.ofSeconds(2), Duration.ofSeconds(5))))

    @Test
    fun `the HTTP client forwards the token and keeps only the id, and every failure is an outage`() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val id = UUID.randomUUID()
        var status = 201
        var seen = ""
        var answer = """{"id":"$id","portalAccessId":"${UUID.randomUUID()}","expiresAt":"2026-12-25T10:00:00Z"}"""
        server.createContext("/v1/contact-invites") { exchange ->
            seen = exchange.requestHeaders.getFirst("Authorization") + " " + exchange.requestBody.readBytes().decodeToString()
            val bytes = answer.toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
        try {
            val access = UUID.randomUUID()
            val client = invitations("http://127.0.0.1:${server.address.port}/")
            client.invite(access, "contact@example.test", "token-1") shouldBe id
            seen shouldBe """Bearer token-1 {"portalAccessId":"$access","email":"contact@example.test"}"""
            listOf(400, 403, 500).forEach {
                status = it
                shouldThrow<IdentityUnavailableException> { client.invite(access, "contact@example.test", "token-1") }
            }
            status = 201
            answer = """{"id":"$id"}"""
            shouldThrow<IdentityUnavailableException> { client.invite(access, "contact@example.test", "token-1") }
        } finally {
            server.stop(0)
        }
        shouldThrow<IdentityUnavailableException> { invitations("http://127.0.0.1:1").invite(id, "contact@example.test", null) }
    }
}
