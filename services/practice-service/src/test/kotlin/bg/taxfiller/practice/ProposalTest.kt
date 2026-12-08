package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import java.util.UUID

/** Proposals: drafting with lines, `send`, the e-signature callback, the signed lock and the engagements it makes. */
class ProposalTest : PracticeTestBase() {
    /** A firm with two services, a prospect with an entity and a signer, and a draft proposal of two lines. */
    private inner class Setup {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val signer = contactOf(partner, client.id)

        init {
            service(partner, "vat_monthly")
            service(partner, "annual_accounts", "yearly")
        }

        fun lines() =
            listOf(
                mapOf("serviceKey" to "vat_monthly", "from" to "2026-02-01", "fee" to fee("150.00")),
                mapOf("serviceKey" to "annual_accounts", "fee" to fee("600.50")),
            )

        fun draft(
            who: Member = accountant,
            withSigner: Boolean = true,
        ): Answer {
            val body =
                mapOf("clientId" to client.id, "entityId" to entity.id, "title" to "Bookkeeping and VAT", "lines" to lines()) +
                    (if (withSigner) mapOf("recipientId" to signer.id) else emptyMap())
            return create("proposals", who, body).also { it.status shouldBe 201 }
        }

        fun sent(): Answer {
            val draft = draft()
            return send(draft.id, accountant, draft.ifMatch()).also { it.status shouldBe 200 }
        }
    }

    private fun callback(
        outcome: String,
        eventId: String = someone(),
    ) = mapOf("eventId" to eventId, "outcome" to outcome, "occurredAt" to "2026-03-15T10:00:00Z", "signedDocumentRef" to "ref-1")

    @Test
    fun `a draft holds lines with their total and offers the send command`() {
        val s = Setup()
        val draft = s.draft()
        draft.body!!["status"]["key"].asText() shouldBe "draft"
        draft.body!!["data"]["total"]["amount"].asText() shouldBe "750.50"
        draft.body!!["data"]["total"]["currency"].asText() shouldBe "EUR"
        draft.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("send", "edit", "delete")
        draft.body!!["actions"][0]["kind"].asText() shouldBe "command"
        val mixed = s.lines() + mapOf("serviceKey" to "vat_monthly", "from" to "2025-12-01", "fee" to fee("10.00", "BGN"))
        val edited = patch("proposals/${draft.id}", s.accountant, draft.ifMatch(), mapOf("lines" to mixed, "total" to fee("1.00")))
        edited.status shouldBe 200
        edited.body!!["data"].has("total") shouldBe false
        patch(
            "proposals/${draft.id}",
            s.accountant,
            edited.ifMatch(),
            mapOf(
                "lines" to listOf(mapOf("serviceKey" to "nope", "fee" to fee("1.00"))),
            ),
        ).body!!["errors"][0]["field"]
            .asText() shouldBe "lines[0].serviceKey"
        val otherContact = contactOf(s.partner, newClient(s.partner).id)
        patch("proposals/${draft.id}", s.accountant, edited.ifMatch(), mapOf("recipientId" to otherContact.id))
            .body!!["errors"][0]["field"]
            .asText() shouldBe "recipientId"
        patch("proposals/${draft.id}", s.accountant, edited.ifMatch(), mapOf("clientId" to newClient(s.partner).id))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "immutable"
        get("proposals?client=${s.client.id}&q=VAT", s.accountant).body!!["items"].size() shouldBe 1
        get("proposals?status=draft", s.accountant).body!!["counts"]["draft"].asInt() shouldBe 1
    }

    @Test
    fun `send needs lines, an entity per line and an active signer, and locks the proposal while it is out`() {
        val s = Setup()
        val empty = create("proposals", s.accountant, mapOf("clientId" to s.client.id, "title" to "Empty", "lines" to emptyList<Any>()))
        send(empty.id, s.accountant, empty.ifMatch()).run {
            status shouldBe 400
            body!!["errors"].map { it["field"].asText() } shouldContainExactlyInAnyOrder listOf("lines", "recipientId")
        }
        val noEntity =
            create(
                "proposals",
                s.accountant,
                mapOf("clientId" to s.client.id, "title" to "No entity", "recipientId" to s.signer.id, "lines" to s.lines()),
            )
        send(noEntity.id, s.accountant, noEntity.ifMatch()).body!!["errors"].map { it["field"].asText() } shouldContainExactly
            listOf("lines[0].entityId", "lines[1].entityId")
        val draft = s.draft()
        send(draft.id, s.accountant, null).status shouldBe 428

        val sent = send(draft.id, s.accountant, draft.ifMatch(), body = null)
        sent.status shouldBe 200
        sent.body!!["status"]["key"].asText() shouldBe "sent"
        sent.body!!["data"].has("sentAt") shouldBe true
        sent.body!!["lock"]["reason"].asText() shouldBe "proposal_sent"
        sent.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("withdraw", "decline")
        patch("proposals/${draft.id}", s.accountant, sent.ifMatch(), mapOf("title" to "Changed")).run {
            status shouldBe 409
            body!!["lockReason"].asText() shouldBe "proposal_sent"
        }
        delete("proposals/${draft.id}", s.accountant, sent.ifMatch()).code shouldBe "record_locked"
        send(draft.id, s.accountant, sent.ifMatch()).code shouldBe "transition_not_allowed"
        val event = outboxWhere(PracticeEvents.PROPOSAL_SENT, "proposalId", draft.id).single()
        event["clientId"].asText() shouldBe s.client.id
        event["actorId"].asText() shouldBe s.accountant.sub
        event.toString() shouldNotContain "Please sign"
        inFirm(s.firm) {
            jdbc
                .sql(
                    "select provider from signature_request where proposal_id = ?",
                ).param(UUID.fromString(draft.id))
                .query(String::class.java)
                .single()
        } shouldBe "simple"

        val withdrawn = move("proposals/${draft.id}", s.accountant, sent.ifMatch(), "withdrawn")
        withdrawn.body!!["lock"].isNull shouldBe true
        val reopened = move("proposals/${draft.id}", s.accountant, withdrawn.ifMatch(), "draft")
        reopened.body!!["data"].has("sentAt") shouldBe false
        send(draft.id, s.accountant, reopened.ifMatch()).status shouldBe 200
    }

    @Test
    fun `a signed callback locks the proposal, makes its engagements and the client, once`() {
        val s = Setup()
        val sent = s.sent()
        signCallback(sent.id, callback("viewed")).status shouldBe 204
        get("proposals/${sent.id}", s.accountant).body!!["status"]["key"].asText() shouldBe "viewed"
        val eventId = someone()
        signCallback(sent.id, callback("signed", eventId)).status shouldBe 204
        signCallback(sent.id, callback("signed", eventId)).status shouldBe 204

        val signed = get("proposals/${sent.id}", s.accountant)
        signed.body!!["status"]["key"].asText() shouldBe "signed"
        signed.body!!["data"]["signedAt"].asText() shouldBe "2026-03-15T10:00:00Z"
        signed.body!!["lock"]["reason"].asText() shouldBe "proposal_signed"
        signed.body!!["actions"].size() shouldBe 0
        patch("proposals/${sent.id}", s.partner, signed.ifMatch(), mapOf("title" to "x")).body!!["lockReason"].asText() shouldBe
            "proposal_signed"
        move("proposals/${sent.id}", s.partner, signed.ifMatch(), "withdrawn").body!!["lockReason"].asText() shouldBe "proposal_signed"
        delete("proposals/${sent.id}", s.partner, signed.ifMatch()).code shouldBe "record_locked"
        signCallback(sent.id, callback("declined")).code shouldBe "record_locked"

        val engagements = get("engagements?client=${s.client.id}&sort=createdAt", s.accountant).body!!["items"]
        engagements.size() shouldBe 2
        engagements.map { it["data"]["serviceKey"].asText() } shouldContainExactlyInAnyOrder listOf("vat_monthly", "annual_accounts")
        engagements.forEach {
            it["data"]["proposalId"].asText() shouldBe sent.id
            it["data"]["entityId"].asText() shouldBe s.entity.id
        }
        val yearly = engagements.first { it["data"]["serviceKey"].asText() == "annual_accounts" }
        yearly["data"]["from"].asText() shouldBe "2026-03-15"
        delete("engagements/${yearly["id"].asText()}", s.partner, "\"1\"").body!!["reason"].asText() shouldBe "from_proposal"

        get("clients/${s.client.id}", s.partner).body!!["status"]["key"].asText() shouldBe "client"
        outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, s.client.id).single()["actorId"].isNull shouldBe true
        val signedEvent = outboxWhere(PracticeEvents.PROPOSAL_SIGNED, "proposalId", sent.id).single()
        signedEvent["clientId"].asText() shouldBe s.client.id
        signedEvent["actorId"].isNull shouldBe true
        signedEvent["engagements"].map { it["engagementId"].asText() } shouldContainExactlyInAnyOrder engagements.map { it["id"].asText() }
        signedEvent["engagements"].forEach {
            it["entityId"].asText() shouldBe s.entity.id
            it["period"].isTextual shouldBe true
        }
        outboxWhere(PracticeEvents.ENGAGEMENT_CREATED, "proposalId", sent.id).size shouldBe 0
        engagements.forEach { outboxWhere(PracticeEvents.ENGAGEMENT_CREATED, "engagementId", it["id"].asText()).size shouldBe 1 }

        val history = get("proposals/${sent.id}/history", s.accountant).body!!["items"]
        history.map { if (it.path("to").isTextual) it["to"].asText() else "-" } shouldContainExactly listOf("signed", "viewed", "sent", "-")
        history[0]["actorId"].asText() shouldBe s.signer.id
    }

    @Test
    fun `a callback is refused without the provider's signature, for no signing request and out of order`() {
        val s = Setup()
        val sent = s.sent()
        signCallback(sent.id, callback("signed"), key = "another-key").run {
            status shouldBe 401
            code shouldBe "invalid_signature"
        }
        val unsigned =
            read(
                mvc
                    .post("/v1/proposals/${sent.id}/sign-callback") {
                        contentType = MediaType.APPLICATION_JSON
                        content = json.writeValueAsString(callback("signed"))
                    }.andReturn()
                    .response,
            )
        unsigned.code shouldBe "invalid_signature"
        signCallback(sent.id, mapOf("eventId" to someone(), "outcome" to "maybe")).code shouldBe "validation_failed"
        signCallback(s.draft().id, callback("signed")).status shouldBe 404
        signCallback(UUID.randomUUID().toString(), callback("signed")).status shouldBe 404
        val declined = signCallback(sent.id, callback("declined"))
        declined.status shouldBe 204
        get("proposals/${sent.id}", s.accountant).body!!["status"]["key"].asText() shouldBe "declined"
        signCallback(sent.id, callback("viewed")).code shouldBe "transition_not_allowed"
        get("engagements?client=${s.client.id}", s.accountant).body!!["items"].size() shouldBe 0
        get("clients/${s.client.id}", s.partner).body!!["status"]["key"].asText() shouldBe "prospect"
    }

    @Test
    fun `access - writing is proposal write, another firm and a restricted client see nothing`() {
        val s = Setup()
        val draft = s.draft()
        val reception = member(s.firm, "reception")
        create("proposals", reception, mapOf("clientId" to s.client.id, "title" to "x", "lines" to emptyList<Any>())).code shouldBe
            "permission_missing"
        send(draft.id, reception, draft.ifMatch()).code shouldBe "permission_missing"
        get("proposals/${draft.id}", reception).body!!["actions"].size() shouldBe 0
        val stranger = partner(newFirm())
        get("proposals/${draft.id}", stranger).status shouldBe 404
        send(draft.id, stranger, draft.ifMatch()).status shouldBe 404
        create("assignments", s.partner, mapOf("clientId" to s.client.id, "leadId" to s.partner.sub, "restricted" to true))
        get("proposals/${draft.id}", s.accountant).status shouldBe 404
        get("proposals/${draft.id}/history", s.accountant).status shouldBe 404
        get("proposals", s.accountant).body!!["items"].size() shouldBe 0
        get("proposals?assignee=${s.partner.sub}", s.partner).body!!["items"].size() shouldBe 1
        val key = someone()
        val body = mapOf("clientId" to s.client.id, "title" to "Retry", "lines" to emptyList<Any>())
        create("proposals", s.partner, body, key).id shouldBe create("proposals", s.partner, body, key).id
    }

    @Test
    fun `row-level security - another firm bound sees no catalogue, engagement, proposal or signing rows`() {
        val s = Setup()
        val sent = s.sent()
        signCallback(sent.id, callback("signed")).status shouldBe 204
        listOf("service", "engagement", "proposal", "signature_request", "signature_event").forEach { table ->
            val mine = inFirm(s.firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }
            val theirs = inFirm(newFirm()) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }
            val none = inFirm(null) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }
            (mine > 0) shouldBe true
            theirs shouldBe 0
            none shouldBe 0
        }
        val opened =
            inFirm(null) {
                jdbc
                    .sql("select set_config('app.callback_proposal', ?, true)")
                    .param(sent.id)
                    .query(String::class.java)
                    .single()
                listOf("signature_request", "proposal").map { jdbc.sql("select count(*) from $it").query(Int::class.java).single() }
            }
        opened shouldContainExactly listOf(1, 0)
    }
}
