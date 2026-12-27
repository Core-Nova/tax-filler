package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.authz.PermissionGuard
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired

/**
 * Portal access: invite, join by accepting, rights, remove, invite again; every change feeds the
 * projection the decision function reads for portal contacts (`portalAccess`) and is announced.
 */
class PortalAccessTest : PracticeTestBase() {
    @Autowired lateinit var guard: PermissionGuard

    /** What the decision function answers for the portal contact [sub] asking [permission] on a record of [clientId]. */
    private fun contactMay(
        firm: String,
        sub: String,
        clientId: String,
        permission: Permission,
    ): Decision {
        val contact = Subject.Person(sub, ws = firm, wsRoles = setOf("contact"))
        val record = Resource("proposal", someone(), owner = null, firm = firm, client = clientId)
        return guard.decide(contact, listOf(permission), record)
    }

    @Test
    fun `a contact who joined may sign, pay or upload for their client group as long as the access is active`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val contact = contactOf(partner, client.id)
        val account = someone()
        val body =
            mapOf(
                "clientId" to client.id,
                "contactId" to contact.id,
                "rights" to listOf("upload", "sign", "sign"),
                "entityIds" to listOf(entity.id),
                "accountId" to account,
            )
        val invited = create("portal-access", accountant, body)
        invited.status shouldBe 201
        invited.body!!["type"].asText() shouldBe "portal_access"
        invited.body!!["status"]["key"].asText() shouldBe "invited"
        invited.body!!["data"]["rights"].map { it.asText() } shouldContainExactly listOf("sign", "upload")
        invited.body!!["data"].has("accountId") shouldBe false
        invited.body!!["data"].has("invitedAt") shouldBe true
        invited.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("remove", "invite", "edit", "delete")
        create("portal-access", accountant, body).code shouldBe "duplicate"
        contactMay(firm, account, client.id, Permission.PORTAL_SIGN).shouldBeInstanceOf<Decision.Deny>()

        move("portal-access/${invited.id}", accountant, invited.ifMatch(), "active", mapOf("accountId" to account)).code shouldBe
            "transition_not_allowed"
        val joined = joinPortal(invited, accountant, account)
        joined.body!!["status"]["key"].asText() shouldBe "active"
        joined.body["data"]["accountId"].asText() shouldBe account
        joined.body["data"].has("invitationId") shouldBe false
        contactMay(firm, account, client.id, Permission.PORTAL_SIGN).shouldBeInstanceOf<Decision.Allow>()
        contactMay(firm, account, client.id, Permission.PORTAL_READ).shouldBeInstanceOf<Decision.Allow>()
        contactMay(firm, account, client.id, Permission.PORTAL_PAY).shouldBeInstanceOf<Decision.Deny>()
        contactMay(firm, account, newClient(partner).id, Permission.PORTAL_SIGN).shouldBeInstanceOf<Decision.Deny>()
        contactMay(firm, someone(), client.id, Permission.PORTAL_SIGN).shouldBeInstanceOf<Decision.Deny>()

        val paying = patch("portal-access/${invited.id}", accountant, joined.ifMatch(), mapOf("rights" to listOf("sign", "pay")))
        paying.body!!["data"]["accountId"].asText() shouldBe account
        contactMay(firm, account, client.id, Permission.PORTAL_PAY).shouldBeInstanceOf<Decision.Allow>()
        contactMay(firm, account, client.id, Permission.PORTAL_UPLOAD).shouldBeInstanceOf<Decision.Deny>()

        val removed = move("portal-access/${invited.id}", accountant, paying.ifMatch(), "removed")
        contactMay(firm, account, client.id, Permission.PORTAL_READ).shouldBeInstanceOf<Decision.Deny>()
        val again = move("portal-access/${invited.id}", accountant, removed.ifMatch(), "invited")
        again.body!!["status"]["key"].asText() shouldBe "invited"
        contactMay(firm, account, client.id, Permission.PORTAL_READ).shouldBeInstanceOf<Decision.Deny>()
        again.body["data"].has("accountId") shouldBe false
        val rejoined = joinPortal(again, accountant, account)
        rejoined.body!!["data"]["accountId"].asText() shouldBe account
        contactMay(firm, account, client.id, Permission.PORTAL_SIGN).shouldBeInstanceOf<Decision.Allow>()

        val events = outboxWhere(PracticeEvents.PORTAL_ACCESS_CHANGED, "portalAccessId", invited.id)
        events.map { it["active"].asBoolean() } shouldContainExactly listOf(false, true, true, false, false, true)
        events.map { it["status"].asText() } shouldContainExactly listOf("invited", "active", "active", "removed", "invited", "active")
        events[1]["accountId"].asText() shouldBe account
        events[1]["contactId"].asText() shouldBe contact.id
        events[2]["rights"].map { it.asText() } shouldContainExactly listOf("pay", "sign")
        events[1]["entityIds"].map { it.asText() } shouldContainExactly listOf(entity.id)
        events.forEach { it.toString() shouldNotContain "Example Signer" }
        get("portal-access/${invited.id}/history", accountant).body!!["items"].map { it["kind"].asText() } shouldContainExactly
            listOf("transition", "edited", "transition", "transition", "edited", "transition", "edited", "created")

        delete("portal-access/${invited.id}", accountant, rejoined.ifMatch()).status shouldBe 204
        contactMay(firm, account, client.id, Permission.PORTAL_SIGN).shouldBeInstanceOf<Decision.Deny>()
        outboxWhere(PracticeEvents.PORTAL_ACCESS_CHANGED, "portalAccessId", invited.id).last().let {
            it["active"].asBoolean() shouldBe false
            it["status"].asText() shouldBe "deleted"
        }
    }

    @Test
    fun `a contact reads the entities of their own access, by name and kind only`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val first = entityOf(partner, client.id)
        val second = entityOf(partner, client.id)
        entityOf(partner, newClient(partner).id)
        val contact = member(firm, "contact")
        val path = "portal/clients/${client.id}/entities"
        get(path, contact).status shouldBe 404
        val body = mapOf("clientId" to client.id, "contactId" to contactOf(partner, client.id).id, "rights" to emptyList<Any>())
        val invited = create("portal-access", partner, body + ("entityIds" to listOf(second.id)))
        val joined = joinPortal(invited, partner, contact.sub)

        val named = get(path, contact)
        named.status shouldBe 200
        val only = named.body!!["items"].single()
        only["id"].asText() shouldBe second.id
        only["clientId"].asText() shouldBe client.id
        only["name"].asText() shouldBe second.body!!["data"]["name"].asText()
        only["kind"].asText() shouldBe second.body["data"]["entityKind"].asText()
        only.fieldNames().asSequence().toList() shouldContainExactly listOf("id", "clientId", "name", "kind")

        val all = patch("portal-access/${invited.id}", partner, joined.ifMatch(), mapOf("entityIds" to emptyList<Any>()))
        get(path, contact).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(first.id, second.id)

        get("portal/clients/${newClient(partner).id}/entities", contact).status shouldBe 404
        get("portal/clients/${client.id}/entities", member(newFirm(), "contact")).status shouldBe 404
        move("portal-access/${invited.id}", partner, all.ifMatch(), "removed").status shouldBe 200
        get(path, contact).status shouldBe 404
    }

    @Test
    fun `the contact, entities and rights are checked`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val contact = contactOf(partner, client.id)
        val otherContact = contactOf(partner, newClient(partner).id)
        val otherEntity = entityOf(partner, newClient(partner).id)
        val access = { extra: Map<String, Any?> ->
            mapOf("clientId" to client.id, "contactId" to contact.id, "rights" to listOf("sign")) +
                extra
        }
        create("portal-access", partner, access(mapOf("contactId" to otherContact.id))).body!!["errors"][0]["code"].asText() shouldBe
            "not_found"
        create("portal-access", partner, access(mapOf("rights" to listOf("fly")))).body!!["errors"][0]["field"].asText() shouldBe
            "rights[0]"
        create(
            "portal-access",
            partner,
            access(mapOf("entityIds" to listOf(otherEntity.id))),
        ).body!!["errors"][0]["field"].asText() shouldBe
            "entityIds[0]"
        val inactive = move("contacts/${contact.id}", partner, contact.ifMatch(), "inactive")
        inactive.status shouldBe 200
        create("portal-access", partner, access(emptyMap())).body!!["errors"][0]["code"].asText() shouldBe "inactive"
        val active = move("contacts/${contact.id}", partner, inactive.ifMatch(), "active")
        val created = create("portal-access", partner, access(emptyMap()))
        created.status shouldBe 201
        patch("portal-access/${created.id}", partner, created.ifMatch(), mapOf("contactId" to otherContact.id))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "immutable"
        active.status shouldBe 200
    }

    @Test
    fun `access - reception may not write, another firm and a restricted client see nothing, a retry creates nothing`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val contact = contactOf(partner, client.id)
        val body = mapOf("clientId" to client.id, "contactId" to contact.id, "rights" to listOf("upload"))
        val key = someone()
        val created = create("portal-access", partner, body, key)
        create("portal-access", partner, body, key).id shouldBe created.id
        val reception = member(firm, "reception")
        create("portal-access", reception, body).code shouldBe "permission_missing"
        move("portal-access/${created.id}", reception, created.ifMatch(), "removed").code shouldBe "permission_missing"
        patch("portal-access/${created.id}", partner, "\"9\"", mapOf("rights" to listOf("pay"))).code shouldBe "record_changed"
        get("portal-access/${created.id}", partner(newFirm())).status shouldBe 404
        val outsider = accountant(firm)
        create("assignments", partner, mapOf("clientId" to client.id, "leadId" to partner.sub, "restricted" to true)).status shouldBe 201
        get("portal-access/${created.id}", outsider).status shouldBe 404
        get("portal-access?client=${client.id}", outsider).body!!["items"].size() shouldBe 0
        get("portal-access?client=${client.id}", partner).body!!["counts"]["invited"].asInt() shouldBe 1
    }
}
