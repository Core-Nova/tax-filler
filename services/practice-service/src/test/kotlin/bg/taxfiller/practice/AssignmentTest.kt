package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import java.util.UUID

/** Assignments and client access: who works on a client, restricted clients (404 for others), the access event. */
class AssignmentTest : PracticeTestBase() {
    private fun assignment(
        clientId: String,
        lead: Member,
        restricted: Boolean = false,
        team: List<Member> = emptyList(),
    ) = mapOf("clientId" to clientId, "leadId" to lead.sub, "teamIds" to team.map { it.sub }, "restricted" to restricted)

    @Test
    fun `a restricted client is visible to its assigned members and partners only, everyone else gets 404`() {
        val firm = newFirm()
        val partner = partner(firm)
        val lead = accountant(firm)
        val other = accountant(firm)
        val client = newClient(partner, "Example Private")
        val open = newClient(partner, "Example Open")
        val entity = create("entities", partner, mapOf("clientId" to client.id, "name" to "Example Ltd", "entityKind" to "company"))
        val created = create("assignments", partner, assignment(client.id, lead, restricted = true))
        created.status shouldBe 201

        get("clients/${client.id}", lead).status shouldBe 200
        get("clients/${client.id}", partner).status shouldBe 200
        get("clients/${client.id}", other).run {
            status shouldBe 404
            code shouldBe "not_found"
        }
        get("entities/${entity.id}", other).status shouldBe 404
        get("assignments/${created.id}", other).status shouldBe 404
        get("clients", other).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(open.id)
        get("clients", lead).body!!["items"].map { it["id"].asText() } shouldContainExactlyInAnyOrder listOf(client.id, open.id)
        get("entities", other).body!!["items"].size() shouldBe 0
        create("facts", other, mapOf("clientId" to client.id, "text" to "Prefers e-mail")).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "clientId"
        }

        val shown = get("clients/${client.id}", partner).body!!["data"]
        shown["leadId"].asText() shouldBe lead.sub
        shown["restricted"].asBoolean() shouldBe true
        get("clients?assignee=${lead.sub}", partner).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(client.id)
        get("assignments?client=${client.id}", partner).body!!["items"].size() shouldBe 1

        val access = outboxEvents(PracticeEvents.CLIENT_ACCESS_CHANGED, client.id).last()
        access["restricted"].asBoolean() shouldBe true
        access["memberIds"].map { it.asText() } shouldContainExactly listOf(lead.sub)
        access["leadId"].asText() shouldBe lead.sub // AF05: whose absence the client sees
        access.has("name") shouldBe false
    }

    @Test
    fun `lifting the restriction or deleting the assignment shows the client to everyone again`() {
        val firm = newFirm()
        val partner = partner(firm)
        val lead = accountant(firm)
        val other = accountant(firm)
        val client = newClient(partner)
        val created = create("assignments", partner, assignment(client.id, lead, restricted = true, team = listOf(other)))
        get("clients/${client.id}", other).status shouldBe 200
        val narrowed = patch("assignments/${created.id}", partner, created.ifMatch(), mapOf("teamIds" to emptyList<String>()))
        narrowed.status shouldBe 200
        get("clients/${client.id}", other).status shouldBe 404
        delete("assignments/${created.id}", partner, narrowed.ifMatch()).status shouldBe 204
        get("clients/${client.id}", other).status shouldBe 200
        get("clients/${client.id}", partner).body!!["data"]["restricted"].asBoolean() shouldBe false
        val last = outboxEvents(PracticeEvents.CLIENT_ACCESS_CHANGED, client.id).last()
        last["restricted"].asBoolean() shouldBe false
        last["memberIds"].size() shouldBe 0
        last["leadId"].isNull shouldBe true
        get("assignments/${created.id}/history", partner).status shouldBe 404
    }

    @Test
    fun `assigning is the partner's, a client has one assignment and it never moves to another client`() {
        val firm = newFirm()
        val partner = partner(firm)
        val lead = accountant(firm)
        val client = newClient(partner)
        create("assignments", lead, assignment(client.id, lead)).code shouldBe "partner_only"
        val created = create("assignments", partner, assignment(client.id, lead))
        create("assignments", partner, assignment(client.id, lead)).run {
            status shouldBe 409
            code shouldBe "duplicate"
        }
        val other = newClient(partner)
        patch("assignments/${created.id}", partner, created.ifMatch(), mapOf("clientId" to other.id)).run {
            status shouldBe 400
            body!!["errors"][0]["code"].asText() shouldBe "immutable"
        }
        move("assignments/${created.id}", partner, created.ifMatch(), "ended").code shouldBe "transition_not_allowed"
        get("assignments/${created.id}", partner).body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("edit", "delete")
        get("assignments/${created.id}", lead).body!!["actions"].size() shouldBe 0
    }

    @Test
    fun `bulk assign reports per client and keeps the restriction`() {
        val firm = newFirm()
        val partner = partner(firm)
        val lead = accountant(firm)
        val backup = accountant(firm)
        val first = newClient(partner)
        val second = newClient(partner)
        create("assignments", partner, assignment(second.id, partner, restricted = true))
        val missing = UUID.randomUUID().toString()
        val foreign = newClient(partner(newFirm()))
        val body =
            mapOf(
                "ids" to listOf(first.id, second.id, missing, foreign.id),
                "action" to "assign",
                "input" to mapOf("leadId" to lead.sub, "backupId" to backup.sub),
            )
        val answer = bulk(partner, body)
        answer.status shouldBe 200
        answer.body!!["results"].map { it["id"].asText() to it["ok"].asBoolean() } shouldContainExactly
            listOf(first.id to true, second.id to true, missing to false, foreign.id to false)
        answer.body!!["results"][2]["code"].asText() shouldBe "not_found"
        get("clients/${first.id}", lead).body!!["data"]["leadId"].asText() shouldBe lead.sub
        get("clients/${second.id}", partner).body!!["data"]["restricted"].asBoolean() shouldBe true
        get("clients/${second.id}", backup).status shouldBe 200
        bulk(partner, body + ("action" to "archive")).code shouldBe "validation_failed"
        bulk(partner, body - "input").body!!["errors"][0]["field"].asText() shouldBe "input.leadId"
        bulk(lead, body).code shouldBe "partner_only"
    }

    private fun bulk(
        who: Member,
        body: Map<String, Any?>,
    ): Answer =
        read(
            mvc
                .post("/v1/clients/bulk") {
                    header("Authorization", "Bearer ${who.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )
}
