package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

/** Client groups: the record pattern end to end (create, read, edit, history) and the offboarding lifecycle. */
class ClientGroupTest : PracticeTestBase() {
    @Test
    fun `a partner creates a client group, reads it with its ETag and finds it in the list with counts`() {
        val firm = newFirm()
        val partner = partner(firm)
        val created = newClient(partner, "Example Holding")
        created.etag shouldBe "\"1\""
        created.body!!["type"].asText() shouldBe "client"
        created.body!!["firmId"].asText() shouldBe firm
        created.body!!["status"]["key"].asText() shouldBe "prospect"
        created.body!!["status"]["tone"].asText() shouldBe "info"
        created.body!!["data"]["restricted"].asBoolean() shouldBe false
        created.body!!["lock"].isNull shouldBe true
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("lose", "edit")

        val read = get("clients/${created.id}", partner)
        read.status shouldBe 200
        read.etag shouldBe "\"1\""
        read.body!!["data"]["name"].asText() shouldBe "Example Holding"

        val page = get("clients", partner)
        page.status shouldBe 200
        page.body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(created.id)
        page.body!!["counts"]["prospect"].asInt() shouldBe 1
        page.body!!["nextCursor"].isNull shouldBe true
    }

    @Test
    fun `a create retried with the same key returns the first record, another body with the key is refused`() {
        val partner = partner(newFirm())
        val key = someone()
        val body = mapOf("name" to "Example Family", "kind" to "family")
        val first = create("clients", partner, body, key)
        val retry = create("clients", partner, body, key)
        first.status shouldBe 201
        retry.status shouldBe 201
        retry.id shouldBe first.id
        get("clients", partner).body!!["items"].size() shouldBe 1
        create("clients", partner, body + ("name" to "Other Family"), key).code shouldBe "idempotency_key_reused"
        val noKey =
            read(
                mvc
                    .post("/v1/clients") {
                        header("Authorization", "Bearer ${partner.token}")
                        contentType = MediaType.APPLICATION_JSON
                        content = json.writeValueAsString(body)
                    }.andReturn()
                    .response,
            )
        noKey.status shouldBe 400
        noKey.body!!["errors"][0]["field"].asText() shouldBe "Idempotency-Key"
    }

    @Test
    fun `an invalid body is a validation failure naming the fields`() {
        val partner = partner(newFirm())
        val answer = create("clients", partner, mapOf("kind" to "castle"))
        answer.status shouldBe 400
        answer.code shouldBe "validation_failed"
        answer.body!!["errors"].map { it["field"].asText() }.toSet() shouldBe setOf("name", "kind")
    }

    @Test
    fun `an edit needs the version read, missing is 428 and stale is 409 with the current version`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        patch("clients/${client.id}", partner, null, mapOf("riskNote" to "Low")).status shouldBe 428
        val edited = patch("clients/${client.id}", partner, client.ifMatch(), mapOf("riskNote" to "Low", "since" to 2026))
        edited.status shouldBe 200
        edited.version shouldBe 2
        edited.etag shouldBe "\"2\""
        edited.body!!["data"]["since"].asInt() shouldBe 2026
        val stale = patch("clients/${client.id}", partner, client.ifMatch(), mapOf("riskNote" to "High"))
        stale.status shouldBe 409
        stale.code shouldBe "record_changed"
        stale.body!!["currentVersion"].asInt() shouldBe 2
        val removed = patch("clients/${client.id}", partner, edited.ifMatch(), mapOf("riskNote" to null))
        removed.body!!["data"].has("riskNote") shouldBe false
        patch("clients/${client.id}", partner, removed.ifMatch(), mapOf("name" to "")).code shouldBe "validation_failed"
    }

    @Test
    fun `history names the changed fields, never their values, newest first`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        patch("clients/${client.id}", partner, client.ifMatch(), mapOf("riskNote" to "Private remark", "since" to 2025))
        val history = get("clients/${client.id}/history", partner)
        history.status shouldBe 200
        history.body!!["items"].map { it["kind"].asText() } shouldContainExactly listOf("edited", "created")
        history.body!!["items"][0]["changes"].map { it.asText() } shouldContainExactly listOf("riskNote", "since")
        history.body!!["items"][0]["actorId"].asText() shouldBe partner.sub
        history.body.toString() shouldNotContain "Private remark"
        get("clients/${client.id}/history?limit=1", partner).body!!["nextCursor"].isNull shouldBe false
        get("clients/${client.id}/history?limit=0", partner).code shouldBe "validation_failed"
    }

    @Test
    fun `a prospect is not moved by hand, and an unknown target is not a move`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        move("clients/${client.id}", partner, client.ifMatch(), "client").code shouldBe "transition_not_allowed"
        move("clients/${client.id}", partner, null, "leaving").status shouldBe 428
    }

    @Test
    fun `offboarding takes a handover date, a former client is locked until it is taken back`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        makeActiveClient(firm, client.id)
        val active = get("clients/${client.id}", partner)
        active.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("offboard", "edit")
        active.body!!["actions"][0]["input"].map { it.asText() } shouldContainExactly listOf("handoverDate")

        move("clients/${client.id}", partner, active.ifMatch(), "leaving").code shouldBe "validation_failed"
        val leaving = move("clients/${client.id}", partner, active.ifMatch(), "leaving", mapOf("handoverDate" to "2026-12-31"))
        leaving.status shouldBe 200
        leaving.body!!["status"]["key"].asText() shouldBe "leaving"
        leaving.body!!["data"]["handoverDate"].asText() shouldBe "2026-12-31"

        val former = move("clients/${client.id}", partner, leaving.ifMatch(), "former")
        former.body!!["lock"]["reason"].asText() shouldBe "client_former"
        former.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("takeback")
        val locked = patch("clients/${client.id}", partner, former.ifMatch(), mapOf("riskNote" to "x"))
        locked.status shouldBe 409
        locked.code shouldBe "record_locked"
        locked.body!!["lockReason"].asText() shouldBe "client_former"

        val back = move("clients/${client.id}", partner, former.ifMatch(), "client")
        back.body!!["status"]["key"].asText() shouldBe "client"
        back.body!!["lock"].isNull shouldBe true
        back.body!!["data"].has("handoverDate") shouldBe false

        val events = outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, client.id)
        events.map { it["from"].asText() + ">" + it["to"].asText() } shouldContainExactly
            listOf("client>leaving", "leaving>former", "former>client")
        events[0]["firmId"].asText() shouldBe firm
        events[0]["actorId"].asText() shouldBe partner.sub
        events.map { it.fieldNames().asSequence().toSet() }.flatten().toSet() shouldNotContain "name"
        val lines = get("clients/${client.id}/history", partner).body!!["items"]
        lines[0]["kind"].asText() shouldBe "transition"
        lines[0]["from"].asText() shouldBe "former"
        lines[0]["to"].asText() shouldBe "client"
    }

    @Test
    fun `offboarding is the partner's, writing is not reception's`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        makeActiveClient(firm, client.id)
        val current = get("clients/${client.id}", partner)
        val accountant = accountant(firm)
        get("clients/${client.id}", accountant).body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("edit")
        val refused = move("clients/${client.id}", accountant, current.ifMatch(), "leaving", mapOf("handoverDate" to "2026-12-31"))
        refused.status shouldBe 403
        refused.code shouldBe "partner_only"
        val reception = member(firm, "reception")
        create("clients", reception, mapOf("name" to "Example", "kind" to "person")).run {
            status shouldBe 403
            code shouldBe "permission_missing"
        }
        patch("clients/${client.id}", reception, current.ifMatch(), mapOf("riskNote" to "x")).code shouldBe "permission_missing"
        get("clients/${client.id}", reception).body!!["actions"].size() shouldBe 0
    }

    @Test
    fun `another firm's client does not exist for a member of this firm`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        val stranger = partner(newFirm())
        get("clients/${client.id}", stranger).run {
            status shouldBe 404
            code shouldBe "not_found"
        }
        patch("clients/${client.id}", stranger, client.ifMatch(), mapOf("riskNote" to "x")).status shouldBe 404
        get("clients/${client.id}/history", stranger).status shouldBe 404
        get("clients", stranger).body!!["items"].size() shouldBe 0
        get("clients/${UUID.randomUUID()}", partner).status shouldBe 404
        get("clients/not-a-uuid", partner).status shouldBe 404
    }

    @Test
    fun `a token without an active firm sees no firm records`() {
        val person = tokens.user(someone())
        val answer = read(mvc.get("/v1/clients") { header("Authorization", "Bearer $person") }.andReturn().response)
        answer.status shouldBe 404
        read(mvc.get("/v1/clients").andReturn().response).status shouldBe 401
    }

    @Test
    fun `lists filter, search, sort and page with a cursor`() {
        val firm = newFirm()
        val partner = partner(firm)
        listOf("Alpha Family", "Beta Family", "Gamma Family").forEach { newClient(partner, it) }
        val active = newClient(partner, "Delta Family")
        makeActiveClient(firm, active.id)
        get("clients?status=client", partner).body!!["items"].map { it["data"]["name"].asText() } shouldContainExactly
            listOf("Delta Family")
        get("clients?q=amm", partner).body!!["items"].map { it["data"]["name"].asText() } shouldContainExactly listOf("Gamma Family")
        val first = get("clients?sort=name&limit=2", partner)
        first.body!!["items"].map { it["data"]["name"].asText() } shouldContainExactly listOf("Alpha Family", "Beta Family")
        first.body!!["counts"]["prospect"].asInt() shouldBe 3
        first.body!!["counts"]["client"].asInt() shouldBe 1
        val cursor = first.body!!["nextCursor"].asText()
        val second = get("clients?sort=name&limit=2&cursor=$cursor", partner)
        second.body!!["items"].map { it["data"]["name"].asText() } shouldContainExactly listOf("Delta Family", "Gamma Family")
        second.body!!.has("counts") shouldBe false
        second.body!!["nextCursor"].isNull shouldBe true
        get("clients?sort=-name&limit=1", partner).body!!["items"][0]["data"]["name"].asText() shouldBe "Gamma Family"
        get("clients?sort=colour", partner).code shouldBe "validation_failed"
        get("clients?limit=101", partner).code shouldBe "validation_failed"
        get("clients?cursor=nonsense", partner).code shouldBe "validation_failed"
        get("clients?assignee=not-a-uuid", partner).code shouldBe "validation_failed"
        get("clients?status=former", partner).body!!["items"].size() shouldBe 0
        get("clients?q=nobody", partner).body!!["counts"].size() shouldBe 0
    }
}
