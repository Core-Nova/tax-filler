package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Intake forms: answers of the allowed kinds, send, recall, submit, reopen, and access. */
class IntakeFormTest : PracticeTestBase() {
    private fun form(
        clientId: String,
        answers: List<Map<String, Any?>> = emptyList(),
    ) = mapOf("clientId" to clientId, "templateKey" to "new_company", "answers" to answers)

    @Test
    fun `a form is sent, submitted and reopened, with its times set by the server`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val client = newClient(partner)
        val answers =
            listOf(
                mapOf("question" to "registered_address", "answer" to "Example Street 1"),
                mapOf("question" to "employees", "answer" to 3),
                mapOf("question" to "vat_registered", "answer" to false),
                mapOf("question" to "notes", "answer" to null),
            )
        val created = create("intake-forms", accountant, form(client.id, answers) + ("sentAt" to "2026-01-01T00:00:00Z"))
        created.status shouldBe 201
        created.body!!["type"].asText() shouldBe "intake_form"
        created.body!!["data"].has("sentAt") shouldBe false
        created.body!!["data"]["answers"][1]["answer"].asInt() shouldBe 3
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("send", "edit", "delete")

        val sent = move("intake-forms/${created.id}", accountant, created.ifMatch(), "sent")
        sent.body!!["data"].has("sentAt") shouldBe true
        val recalled = move("intake-forms/${created.id}", accountant, sent.ifMatch(), "draft")
        recalled.body!!["data"].has("sentAt") shouldBe false
        val again = move("intake-forms/${created.id}", accountant, recalled.ifMatch(), "sent")
        move("intake-forms/${created.id}", accountant, again.ifMatch(), "draft").status shouldBe 200
        val resent = move("intake-forms/${created.id}", accountant, get("intake-forms/${created.id}", accountant).ifMatch(), "sent")
        val submitted = move("intake-forms/${created.id}", accountant, resent.ifMatch(), "submitted")
        submitted.body!!["data"].has("submittedAt") shouldBe true
        move("intake-forms/${created.id}", accountant, submitted.ifMatch(), "draft").code shouldBe "transition_not_allowed"
        val reopened = move("intake-forms/${created.id}", accountant, submitted.ifMatch(), "sent")
        reopened.body!!["data"].has("submittedAt") shouldBe false
        val edited =
            patch(
                "intake-forms/${created.id}",
                accountant,
                reopened.ifMatch(),
                mapOf("answers" to listOf(mapOf("question" to "employees", "answer" to 4)), "submittedAt" to "2026-01-01T00:00:00Z"),
            )
        edited.body!!["data"]["answers"].size() shouldBe 1
        edited.body!!["data"].has("submittedAt") shouldBe false
        edited.body!!["data"].has("sentAt") shouldBe true
        patch("intake-forms/${created.id}", accountant, reopened.ifMatch(), mapOf("templateKey" to "other")).code shouldBe "record_changed"
        val history = get("intake-forms/${created.id}/history", accountant).body!!["items"]
        history[0]["kind"].asText() shouldBe "edited"
        history[0]["changes"].map { it.asText() } shouldContainExactly listOf("answers")
        history.size() shouldBe 9
        get("intake-forms?client=${client.id}&status=sent", accountant).body!!["items"].size() shouldBe 1
        delete("intake-forms/${created.id}", accountant, edited.ifMatch()).status shouldBe 204
    }

    @Test
    fun `answers are a text, a number, yes or no, or empty`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        create("intake-forms", partner, form(client.id, listOf(mapOf("question" to "address", "answer" to mapOf("street" to "x"))))).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "answers[0].answer"
        }
        create("intake-forms", partner, form(client.id, listOf(mapOf("question" to "address", "answer" to "x".repeat(2001)))))
            .body!!["errors"][0]["field"]
            .asText() shouldBe "answers[0].answer"
        create("intake-forms", partner, form(client.id, listOf(mapOf("answer" to "x")))).body!!["errors"][0]["field"].asText() shouldBe
            "answers[0].question"
        create("intake-forms", partner, mapOf("clientId" to client.id, "templateKey" to "Not A Key"))
            .body!!["errors"][0]["field"]
            .asText() shouldBe "templateKey"
    }

    @Test
    fun `access - reception may not write, another firm and a restricted client see nothing, a retry creates nothing`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val key = someone()
        val created = create("intake-forms", partner, form(client.id), key)
        create("intake-forms", partner, form(client.id), key).id shouldBe created.id
        val reception = member(firm, "reception")
        create("intake-forms", reception, form(client.id)).code shouldBe "permission_missing"
        move("intake-forms/${created.id}", reception, created.ifMatch(), "sent").code shouldBe "permission_missing"
        get("intake-forms/${created.id}", reception).status shouldBe 200
        get("intake-forms/${created.id}", partner(newFirm())).status shouldBe 404
        val outsider = accountant(firm)
        create("assignments", partner, mapOf("clientId" to client.id, "leadId" to partner.sub, "restricted" to true)).status shouldBe 201
        get("intake-forms/${created.id}", outsider).status shouldBe 404
        get("intake-forms", outsider).body!!["items"].size() shouldBe 0
        delete("intake-forms/${created.id}", outsider, created.ifMatch()).status shouldBe 404
    }
}
