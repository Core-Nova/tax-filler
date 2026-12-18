package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

/**
 * AF39: roles of contacts, pinned facts and their limit, related people, referral source and the lead pipeline
 * (flag `firm.crm`, on here). Made-up names only.
 */
class CrmTest : PracticeTestBase() {
    private fun refusal(answer: Answer): Pair<String, String> =
        answer.body!!["errors"][0].let { it["field"].asText() to it["code"].asText() }

    @Test
    fun `a contact has several roles per entity, payroll and manager included`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        val entity = create("entities", partner, mapOf("clientId" to client.id, "name" to "Example Ltd", "entityKind" to "company"))
        val roles =
            listOf(
                mapOf("entityId" to entity.id, "role" to "owner"),
                mapOf("entityId" to entity.id, "role" to "payroll"),
                mapOf("role" to "manager"),
            )
        val contact = create("contacts", partner, mapOf("clientId" to client.id, "name" to "Example Person", "roles" to roles))
        contact.status shouldBe 201
        contact.body!!["data"]["roles"].map { it["role"].asText() } shouldContainExactly listOf("owner", "payroll", "manager")
        val bad =
            create(
                "contacts",
                partner,
                mapOf(
                    "clientId" to client.id,
                    "name" to "Other Person",
                    "roles" to listOf(mapOf("role" to "boss")),
                ),
            )
        bad.status shouldBe 400
    }

    @Test
    fun `at most ten facts are pinned on a client, the text stays out of events and the author is the pinner`() {
        val firm = newFirm()
        val partner = partner(firm)
        val other = partner(firm)
        val client = newClient(partner)
        val facts = (1..10).map { create("facts", partner, mapOf("clientId" to client.id, "text" to "Example fact number $it")) }
        facts.forEach { it.status shouldBe 201 }
        facts[0].body!!["data"]["pinnedBy"].asText() shouldBe partner.sub
        refusal(create("facts", partner, mapOf("clientId" to client.id, "text" to "One too many"))) shouldBe ("text" to "limit_reached")
        val elsewhere = newClient(partner, "Other Family")
        create("facts", partner, mapOf("clientId" to elsewhere.id, "text" to "Fits here")).status shouldBe 201
        delete("facts/${facts[0].id}", other, facts[0].ifMatch()).status shouldBe 204
        create("facts", partner, mapOf("clientId" to client.id, "text" to "Room again")).status shouldBe 201
        val payloads =
            jdbc
                .sql("select payload::text from outbox_event where payload::text like '%Example fact%'")
                .query(String::class.java)
                .list()
        payloads.size shouldBe 0
        val history = get("facts/${facts[1].id}/history", partner).body!!.toString()
        history shouldNotContain "Example fact"
    }

    @Test
    fun `a client group names where it came from`() {
        val partner = partner(newFirm())
        val created =
            create(
                "clients",
                partner,
                mapOf(
                    "name" to "Referred Family",
                    "kind" to "family",
                    "referralSource" to "partner",
                    "referralNote" to "Introduced at a breakfast",
                ),
            )
        created.status shouldBe 201
        created.body!!["data"]["referralSource"].asText() shouldBe "partner"
        refusal(patch("clients/${created.id}", partner, created.ifMatch(), mapOf("referralSource" to "telepathy"))) shouldBe
            ("referralSource" to "Pattern")
    }

    @Test
    fun `related people link a client or a contact of another client, to exactly one target`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val a = newClient(partner, "Family A")
        val b = newClient(partner, "Family B")
        val contactB = create("contacts", partner, mapOf("clientId" to b.id, "name" to "Person B", "roles" to emptyList<Any>()))
        val contactA = create("contacts", partner, mapOf("clientId" to a.id, "name" to "Person A", "roles" to emptyList<Any>()))
        val toClient = create("related-people", accountant, mapOf("clientId" to a.id, "relatedClientId" to b.id, "relation" to "partner"))
        toClient.status shouldBe 201
        val toContact =
            create(
                "related-people",
                accountant,
                mapOf(
                    "clientId" to a.id,
                    "contactId" to contactA.id,
                    "relatedContactId" to contactB.id,
                    "relation" to "spouse",
                    "label" to "wife",
                ),
            )
        toContact.status shouldBe 201
        get("related-people?client=${a.id}", accountant).body!!["items"].size() shouldBe 2
        refusal(create("related-people", partner, mapOf("clientId" to a.id, "relation" to "child"))) shouldBe
            ("relatedClientId" to "exactly_one")
        refusal(
            create(
                "related-people",
                partner,
                mapOf(
                    "clientId" to a.id,
                    "relatedClientId" to b.id,
                    "relatedContactId" to contactB.id,
                    "relation" to "child",
                ),
            ),
        ) shouldBe ("relatedClientId" to "exactly_one")
        refusal(create("related-people", partner, mapOf("clientId" to a.id, "relatedClientId" to a.id, "relation" to "child"))) shouldBe
            ("relatedClientId" to "same_client")
        refusal(
            create(
                "related-people",
                partner,
                mapOf(
                    "clientId" to a.id,
                    "contactId" to contactB.id,
                    "relatedClientId" to b.id,
                    "relation" to "child",
                ),
            ),
        ) shouldBe ("contactId" to "not_found")
        delete("contacts/${contactB.id}", partner, contactB.ifMatch()).code shouldBe "delete_not_allowed"
        delete("related-people/${toContact.id}", accountant, toContact.ifMatch()).status shouldBe 204
        delete("contacts/${contactB.id}", partner, contactB.ifMatch()).status shouldBe 204
    }

    @Test
    fun `related people of a restricted client are hidden and cannot point at one the caller cannot see`() {
        val firm = newFirm()
        val partner = partner(firm)
        val lead = accountant(firm)
        val outsider = accountant(firm)
        val open = newClient(partner, "Open Family")
        val secret = newClient(partner, "Secret Family")
        create("assignments", partner, mapOf("clientId" to secret.id, "leadId" to lead.sub, "restricted" to true)).status shouldBe 201
        val link = create("related-people", lead, mapOf("clientId" to secret.id, "relatedClientId" to open.id, "relation" to "partner"))
        link.status shouldBe 201
        get("related-people/${link.id}", outsider).status shouldBe 404
        get("related-people?client=${secret.id}", outsider).body!!["items"].size() shouldBe 0
        refusal(
            create("related-people", outsider, mapOf("clientId" to open.id, "relatedClientId" to secret.id, "relation" to "partner")),
        ) shouldBe
            ("relatedClientId" to "not_found")
    }

    private fun lead(
        who: Member,
        extra: Map<String, Any?> = emptyMap(),
    ) = create("leads", who, mapOf("name" to "Prospect Example", "kind" to "company", "email" to "prospect@example.test") + extra)

    @Test
    fun `a lead moves through the stages, is lost with a reason and reopened`() {
        val firm = newFirm()
        val partner = partner(firm)
        val owner = accountant(firm)
        val created = lead(partner, mapOf("ownerId" to owner.sub, "nextStepOn" to "2027-01-15", "referralSource" to "web"))
        created.status shouldBe 201
        created.body!!["status"]["key"].asText() shouldBe "new"
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly
            listOf("contact", "propose", "win", "lose", "edit", "delete")
        val contacted = move("leads/${created.id}", owner, created.ifMatch(), "contacted")
        val proposed = move("leads/${created.id}", owner, contacted.ifMatch(), "proposal_sent")
        val back = move("leads/${created.id}", owner, proposed.ifMatch(), "contacted")
        back.body!!["status"]["key"].asText() shouldBe "contacted"
        refusal(move("leads/${created.id}", owner, back.ifMatch(), "lost")) shouldBe ("lostReason" to "required")
        refusal(move("leads/${created.id}", owner, back.ifMatch(), "lost", mapOf("lostReason" to "mood"))) shouldBe
            ("lostReason" to "invalid")
        val lost = move("leads/${created.id}", owner, back.ifMatch(), "lost", mapOf("lostReason" to "price"))
        lost.body!!["data"]["lostReason"].asText() shouldBe "price"
        patch("leads/${created.id}", owner, lost.ifMatch(), mapOf("lostReason" to "other"))
        move("leads/${created.id}", owner, lost.ifMatch(), "won").code shouldBe "transition_not_allowed"
        val reopened = move("leads/${created.id}", owner, lost.ifMatch(), "new")
        reopened.body!!["data"].has("lostReason") shouldBe false
        get("leads?status=new", owner).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `the owner is an active member of the firm`() {
        val firm = newFirm()
        val partner = partner(firm)
        val stranger = partner(newFirm())
        refusal(lead(partner, mapOf("ownerId" to stranger.sub))) shouldBe ("ownerId" to "not_member")
        refusal(lead(partner, mapOf("ownerId" to unannounced(firm).sub))) shouldBe ("ownerId" to "not_member")
    }

    @Test
    fun `winning a lead makes a prospect client group, once, and nothing about it goes out as an event`() {
        val firm = newFirm()
        val partner = partner(firm)
        val created = lead(partner, mapOf("referralSource" to "client", "referralNote" to "Told by an existing client"))
        val won = move("leads/${created.id}", partner, created.ifMatch(), "won")
        won.status shouldBe 200
        val clientId = won.body!!["data"]["clientId"].asText()
        won.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("edit", "delete")
        val client = get("clients/$clientId", partner)
        client.status shouldBe 200
        client.body!!["status"]["key"].asText() shouldBe "prospect"
        client.body!!["data"]["name"].asText() shouldBe "Prospect Example"
        client.body!!["data"]["kind"].asText() shouldBe "company"
        client.body!!["data"]["referralSource"].asText() shouldBe "client"
        move("leads/${created.id}", partner, won.ifMatch(), "lost", mapOf("lostReason" to "price")).code shouldBe "transition_not_allowed"
        val payloads =
            jdbc
                .sql(
                    "select payload::text from outbox_event where payload::text like '%Prospect Example%' or payload::text like '%prospect@example.test%'",
                ).query(String::class.java)
                .list()
        payloads.map { json.readTree(it)["docType"]?.asText() }.toSet() shouldBe setOf("client")
        payloads.none { it.contains("prospect@example.test") } shouldBe true
        get("clients/$clientId/history", partner).body!!["items"][0]["kind"].asText() shouldBe "created"
    }

    @Test
    fun `leads are written by client writers and read by client readers of the same firm only`() {
        val firm = newFirm()
        val partner = partner(firm)
        val created = lead(partner)
        val foreign = partner(newFirm())
        get("leads/${created.id}", foreign).status shouldBe 404
        get("leads", foreign).body!!["items"].size() shouldBe 0
        val reader = member(firm, "read-only")
        get("leads/${created.id}", reader).status shouldBe 200
        lead(reader).status shouldBe 403
        move("leads/${created.id}", reader, created.ifMatch(), "contacted").status shouldBe 403
    }
}
