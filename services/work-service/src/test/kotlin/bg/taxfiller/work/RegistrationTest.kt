package bg.taxfiller.work

import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.ZoneOffset

/** TX14: registrations and certificates: what the kind gives, the way to the entry, the dates in the deadline register, the work after. */
class RegistrationTest : WorkTestBase() {
    private val today = LocalDate.ofInstant(TEST_NOW, ZoneOffset.UTC)
    private val event = today.minusDays(2)

    private fun body(
        kind: String = "manager_change",
        extra: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> = mapOf("kind" to kind, "clientId" to someone(), "entityId" to someone(), "eventDate" to event.toString()) + extra

    private fun deadlinesOf(
        who: Member,
        registration: Answer,
    ) = get("deadlines?entity=${registration.body!!["data"]["entityId"].asText()}", who).body!!["items"]

    private fun step(
        who: Member,
        record: Answer,
        to: String,
        input: Map<String, Any> = emptyMap(),
    ): Answer = move("registrations/${record.id}", who, record.ifMatch(), to, input)

    private fun filed(
        who: Member,
        record: Answer,
    ): Answer = step(who, step(who, record, "signed"), "filed", mapOf("incomingNumber" to "20261210120000"))

    private fun count(firm: String?): Int = inFirm(firm) { jdbc.sql("select count(*) from registration").query(Int::class.java).single() }

    private fun problem(answer: Answer) = answer.body!!["errors"][0].let { it["field"].asText() to it["code"].asText() }

    @Test
    fun `the kinds are served with form, documents, term and fee, and what must be checked`() {
        val types = get("registration-types", accountant(newFirm())).body!!["types"]
        types.map { it["key"].asText() } shouldContain "certificate_tax_residence"
        val change = types.first { it["key"].asText() == "manager_change" }
        change["form"].asText() shouldBe "А4"
        change["term"]["days"].asInt() shouldBe 7
        change["fee"]["electronic"]["amount"].asText() shouldBe "7.67"
        change["fee"]["verify"].asBoolean() shouldBe true
        change["followUps"].map { it["key"].asText() } shouldContain "nra_access"
        types.first { it["key"].asText() == "certificate_status" }.has("fee") shouldBe false
    }

    @Test
    fun `the kind fills the record, and kind, client and entity stay`() {
        val who = accountant(newFirm())
        val made = create("registrations", who, body())
        made.status shouldBe 201
        val data = made.body!!["data"]
        data["title"].asText() shouldBe "Смяна на управител"
        data["due"].asText() shouldBe event.plusDays(7).toString()
        data["fee"]["amount"].asText() shouldBe "7.67"
        data["fee"]["currency"].asText() shouldBe "EUR"
        data["feeVerify"].asBoolean() shouldBe true
        data["documents"].size() shouldBe 4
        data["documents"][0]["docType"].asText() shouldBe "owner_decision"
        val paper = patch("registrations/${made.id}", who, made.ifMatch(), mapOf("channel" to "paper"))
        paper.body!!["data"]["fee"]["amount"].asText() shouldBe "15.34"
        problem(patch("registrations/${made.id}", who, paper.ifMatch(), mapOf("kind" to "freelancer"))) shouldBe ("kind" to "immutable")
        problem(patch("registrations/${made.id}", who, paper.ifMatch(), mapOf("entityId" to someone()))) shouldBe
            ("entityId" to "immutable")
        problem(create("registrations", who, body("unknown_kind"))) shouldBe ("kind" to "not_found")
        problem(create("registrations", who, body() - "entityId")) shouldBe ("entityId" to "required")
        create("registrations", who, body("company_formation") - "entityId").status shouldBe 201
        get("registrations?kind=manager_change", who).body!!["items"].size() shouldBe 1
        get("registrations/${made.id}", accountant(newFirm())).status shouldBe 404
    }

    @Test
    fun `from the client to the entry through instructions, with the dates in the deadline register`() {
        val firm = newFirm()
        val who = accountant(firm)
        var record = create("registrations", who, body())
        deadlinesOf(who, record).single().let {
            it["data"]["ruleKey"].asText() shouldBe "register_change"
            it["data"]["due"].asText() shouldBe event.plusDays(7).toString()
            it["data"]["registrationId"].asText() shouldBe record.id
        }
        record = step(who, step(who, record, "waiting_client"), "signed")
        record.body!!["data"]["signedOn"].asText() shouldBe today.toString()
        problem(step(who, record, "filed")) shouldBe ("input.incomingNumber" to "required")
        val late = mapOf("incomingNumber" to "1", "filedOn" to today.plusDays(1).toString())
        problem(step(who, record, "filed", late)) shouldBe ("input.filedOn" to "in_future")
        step(member(firm, "assistant"), record, "filed", mapOf("incomingNumber" to "1")).status shouldBe 403
        record = step(who, record, "filed", mapOf("incomingNumber" to "20261210120000"))
        deadlinesOf(who, record).single()["status"]["key"].asText() shouldBe "met"

        problem(step(who, record, "instructions")) shouldBe ("input.instructionsDue" to "required")
        val officer = mapOf("instructionsDue" to today.plusDays(3).toString(), "comment" to "Add the copy")
        record = step(who, record, "instructions", officer)
        deadlinesOf(
            who,
            record,
        ).filter { it["status"]["key"].asText() == "upcoming" }.map { it["data"]["due"].asText() } shouldContainExactly
            listOf(today.plusDays(3).toString())
        record = step(who, record, "filed")
        record.body!!["data"].has("instructionsDue") shouldBe false
        record.body!!["data"]["incomingNumber"].asText() shouldBe "20261210120000"
        record = step(who, record, "entered", mapOf("entryNumber" to "E-1"))
        deadlinesOf(who, record).map { it["status"]["key"].asText() }.distinct() shouldContainExactly listOf("met")
        historyMoves("registrations/${record.id}", who) shouldContainExactly
            listOf("entered", "filed", "instructions", "filed", "signed", "waiting_client", "-")
        delete("registrations/${record.id}", who, record.ifMatch()).code shouldBe "delete_not_allowed"
    }

    @Test
    fun `another event date moves the deadline, a second event of the day has its own, a withdrawn one has none`() {
        val who = accountant(newFirm())
        val made = create("registrations", who, body())
        val same = made.body!!["data"].let { mapOf("clientId" to it["clientId"].asText(), "entityId" to it["entityId"].asText()) }
        val second = create("registrations", who, body("address_change", same))
        deadlinesOf(who, made).map { it["data"]["period"].asText() }.sorted() shouldContainExactly listOf("$event", "$event/2")
        val moved = patch("registrations/${made.id}", who, made.ifMatch(), mapOf("eventDate" to today.toString()))
        deadlinesOf(who, made).map { it["data"]["due"].asText() }.sorted() shouldContainExactly
            listOf(event.plusDays(7).toString(), today.plusDays(7).toString())
        val gone = step(who, moved, "withdrawn")
        delete("registrations/${second.id}", who, second.ifMatch()).status shouldBe 204
        deadlinesOf(who, made).shouldBeEmpty()
        step(who, gone, "preparing").status shouldBe 200
        deadlinesOf(who, made).size() shouldBe 1
    }

    @Test
    fun `the work after the entry becomes jobs once, due by its own term`() {
        val who = accountant(newFirm())
        var record = filed(who, create("registrations", who, body()))
        post("registrations/${record.id}/follow-ups", who, emptyMap<String, Any>()).code shouldBe "not_entered"
        record = step(who, record, "entered", mapOf("enteredOn" to today.toString()))
        problem(post("registrations/${record.id}/follow-ups", who, mapOf("keys" to listOf("archive")))) shouldBe ("keys[0]" to "not_found")
        val one = post("registrations/${record.id}/follow-ups", who, mapOf("keys" to listOf("beneficial_owner")))
        one.status shouldBe 200
        val job = get("jobs/${one.body!!["data"]["followUps"][0]["jobId"].asText()}", who).body!!["data"]
        job["due"].asText() shouldBe today.plusDays(7).toString()
        job["serviceKey"].asText() shouldBe "commercial_register_change"
        val all = post("registrations/${record.id}/follow-ups", who, emptyMap<String, Any>())
        all.body!!["data"]["followUps"].size() shouldBe 7
        post("registrations/${record.id}/follow-ups", who, emptyMap<String, Any>()).body!!["version"].asInt() shouldBe
            all.body!!["version"].asInt()
    }

    @Test
    fun `a certificate says when it is expected, and a refused application is prepared again`() {
        val who = accountant(newFirm())
        val record = filed(who, create("registrations", who, body("certificate_no_debts")))
        record.body!!["data"]["expectedOn"].asText() shouldBe today.plusDays(7).toString()
        record.body!!["data"].has("due") shouldBe false
        val again = step(who, step(who, record, "refused", mapOf("comment" to "Wrong form")), "preparing")
        listOf("incomingNumber", "filedOn", "refusedOn", "signedOn", "expectedOn").filter { again.body!!["data"].has(it) }.shouldBeEmpty()
    }

    @Test
    fun `another firm sees and changes no registration, not even in the database`() {
        val firm = newFirm()
        create("registrations", accountant(firm), body()).status shouldBe 201
        count(firm) shouldBe 1
        count(newFirm()) shouldBe 0
        count(null) shouldBe 0
    }
}
