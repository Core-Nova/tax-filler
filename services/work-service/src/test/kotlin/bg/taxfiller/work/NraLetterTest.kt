package bg.taxfiller.work

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The NRA letters register: the record pattern, the reply's pipeline with the partner's approval, and access. */
class NraLetterTest : WorkTestBase() {
    private fun letterBody(
        clientId: String,
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> =
        mapOf("title" to "Example request for documents", "clientId" to clientId, "entityId" to someone(), "due" to "2026-12-16") + extra

    @Test
    fun `a letter is drafted, sent back, approved by someone other than its owner and closed`() {
        val firm = newFirm()
        val owner = accountant(firm)
        val partner = partner(firm)
        val assistant = member(firm, "assistant")
        val key = someone()
        val body = letterBody(someone(), mapOf("ownerId" to owner.sub, "receivedVia" to "email", "partnerApprovedBy" to owner.sub))
        var letter = create("nra-letters", owner, body, key)
        letter.status shouldBe 201
        letter.body!!["data"].has("partnerApprovedBy") shouldBe false
        letter.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("start", "edit")
        create("nra-letters", owner, body, key).id shouldBe letter.id
        create("nra-letters", owner, letterBody(someone()) - "clientId").body!!["errors"][0]["field"].asText() shouldBe "clientId"
        patch(
            "nra-letters/${letter.id}",
            owner,
            letter.ifMatch(),
            mapOf("entityId" to someone()),
        ).body!!["errors"][0]["code"].asText() shouldBe
            "immutable"
        letter = patch("nra-letters/${letter.id}", owner, letter.ifMatch(), mapOf("nraReference" to "EX-1")).also { it.status shouldBe 200 }
        patch("nra-letters/${letter.id}", owner, "\"1\"", mapOf("nraReference" to "EX-2")).code shouldBe "record_changed"

        letter = move("nra-letters/${letter.id}", owner, letter.ifMatch(), "drafting")
        letter = move("nra-letters/${letter.id}", owner, letter.ifMatch(), "approval")
        move("nra-letters/${letter.id}", owner, letter.ifMatch(), "filed").code shouldBe "reviewer_must_differ"
        move("nra-letters/${letter.id}", assistant, letter.ifMatch(), "filed").code shouldBe "permission_missing"
        letter = move("nra-letters/${letter.id}", partner, letter.ifMatch(), "drafting", mapOf("comment" to "Add the example annex"))
        letter = move("nra-letters/${letter.id}", owner, letter.ifMatch(), "approval")
        letter = move("nra-letters/${letter.id}", partner, letter.ifMatch(), "filed").also { it.status shouldBe 200 }
        letter.body!!["data"]["partnerApprovedBy"].asText() shouldBe partner.sub
        letter = move("nra-letters/${letter.id}", owner, letter.ifMatch(), "closed").also { it.status shouldBe 200 }
        historyMoves("nra-letters/${letter.id}", owner) shouldContainExactly
            listOf("closed", "filed", "approval", "drafting", "approval", "drafting", "-", "-")
        get("nra-letters/${letter.id}/history", owner).body!!["items"][3]["note"].asText() shouldBe "Add the example annex"
        get("nra-letters?assignee=${owner.sub}&status=closed", owner).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `another firm's and a restricted client's letters are 404, and reception may not write`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val letter = create("nra-letters", partner, letterBody(client))
        get("nra-letters/${letter.id}", partner(newFirm())).status shouldBe 404
        move("nra-letters/${letter.id}", partner(newFirm()), letter.ifMatch(), "drafting").status shouldBe 404
        val reception = member(firm, "reception")
        get("nra-letters/${letter.id}/history", reception).status shouldBe 200
        create("nra-letters", reception, letterBody(someone())).status shouldBe 403
        move("nra-letters/${letter.id}", reception, letter.ifMatch(), "drafting").status shouldBe 403

        val assigned = accountant(firm)
        restrict(firm, client, assigned.sub)
        get("nra-letters/${letter.id}", accountant(firm)).status shouldBe 404
        get("nra-letters/${letter.id}", assigned).status shouldBe 200
        get("nra-letters/${letter.id}", partner).status shouldBe 200
    }
}
