package bg.taxfiller.work

import bg.taxfiller.work.model.RuleDeadline
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate

/** TX04: job templates from the ready-made services, `once` and `event` work started for a client, and the document list in one step. */
class JobTemplateSeedTest : WorkTestBase() {
    @Autowired lateinit var rulePacks: FakeDeadlineSource

    private fun seed(
        who: Member,
        vararg keys: String,
    ): Answer = post("job-templates/seed", who, mapOf("keys" to keys.toList(), "language" to "en"))

    private fun template(
        who: Member,
        key: String,
    ) = get("job-templates?limit=100", who).body!!["items"].first { it["data"]["serviceKey"].asText() == key }

    private fun start(
        who: Member,
        templateId: String,
        date: String,
        extra: Map<String, Any?> = emptyMap(),
        key: String = someone(),
    ): Answer =
        create("job-templates/$templateId/start", who, mapOf("clientId" to someone(), "entityId" to someone(), "date" to date) + extra, key)

    @Test
    fun `chosen services become templates once, and a rule no pack holds falls back to days and is named`() {
        rulePacks.byYear[2026] = listOf(RuleDeadline("vat_return_monthly", setOf("vat_monthly"), "2026-01", LocalDate.parse("2026-02-14")))
        val firm = newFirm()
        val partner = partner(firm)
        seed(accountant(firm), "vat_monthly").status shouldBe 403
        seed(partner, "vat_monthly", "nope").run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "keys[1]"
        }
        val made = seed(partner, "vat_monthly", "vies_monthly", "company_formation")
        made.status shouldBe 201
        made.body!!["created"].map { it["serviceKey"].asText() } shouldContainExactly
            listOf("vat_monthly", "vies_monthly", "company_formation")
        val fallback = made.body!!["ruleFallbacks"].single()
        fallback["serviceKey"].asText() shouldBe "vies_monthly"
        fallback["dueRule"].asText() shouldBe "vies_declaration_monthly"
        fallback["dueDaysAfterPeriod"].asInt() shouldBe 14

        val vat = template(partner, "vat_monthly")["data"]
        vat["dueRule"].asText() shouldBe "vat_return_monthly"
        vat.has("pendingDueRule") shouldBe false
        vat["checklist"].size() shouldBe 12
        vat["tasks"].map { it["dueOffsetDays"].asInt() } shouldContainExactly listOf(-10, -3, -2)
        vat["requestItems"].map { it["docType"].asText() } shouldContain "customs_import_declaration"
        val vies = template(partner, "vies_monthly")
        vies["data"]["pendingDueRule"].asText() shouldBe "vies_declaration_monthly"
        seed(partner, "vat_monthly").body!!["skipped"].map { it.asText() } shouldContainExactly listOf("vat_monthly")

        val etag = "\"${vies["version"].asInt()}\""
        val edited = patch("job-templates/${vies["id"].asText()}", partner, etag, mapOf("dueDaysAfterPeriod" to 10))
        edited.body!!["data"].has("pendingDueRule") shouldBe false
    }

    @Test
    fun `on-demand work is started on a date, dated by the rule or by days, and its documents asked in the same step`() {
        rulePacks.byYear[2031] =
            listOf(
                RuleDeadline("annual_personal_return", setOf("personal_return"), "2030", LocalDate.parse("2031-04-30")),
                RuleDeadline("annual_personal_return", setOf("personal_return"), "2031", LocalDate.parse("2032-04-30")),
            )
        rulePacks.byYear[2027] = rulePacks.byYear.getValue(2031)
        val firm = newFirm()
        val partner = partner(firm)
        seed(partner, "property_sale_return", "company_formation", "vat_monthly").status shouldBe 201
        val accountant = accountant(firm)

        val sale = start(accountant, template(partner, "property_sale_return")["id"].asText(), "2031-03-10", mapOf("sendRequest" to true))
        sale.status shouldBe 201
        sale.body!!["due"].asText() shouldBe "2032-04-30"
        sale.body!!["dueSource"].asText() shouldBe "rule"
        val job = get("jobs/${sale.body!!["jobId"].asText()}", accountant).body!!
        job["data"]["period"].asText() shouldBe "2031"
        job["data"]["title"].asText() shouldBe "Return for a sale of property, a vehicle or shares"
        get("checklists/${job["id"].asText()}", accountant).body!!["items"].size() shouldBe 9
        get("jobs/${job["id"].asText()}/history", accountant).body!!["items"].last()["actorId"].asText() shouldBe accountant.sub
        val request = get("requests/${sale.body!!["requestId"].asText()}", accountant).body!!
        request["data"]["due"].asText() shouldBe "2032-04-25"
        request["data"]["jobId"].asText() shouldBe job["id"].asText()
        request["data"]["items"].map { it["docType"].asText() } shouldContain "notary_deed"
        request["data"]["items"][0]["kind"].asText() shouldBe "contracts"

        val formation = template(partner, "company_formation")["id"].asText()
        val key = someone()
        val body = mapOf("clientId" to someone(), "entityId" to someone())
        val first = start(accountant, formation, "2031-03-10", body, key)
        first.body!!["due"].asText() shouldBe "2031-03-24"
        first.body!!["dueSource"].asText() shouldBe "days"
        first.body!!.has("requestId") shouldBe false
        start(accountant, formation, "2031-03-10", body, key).body!!["jobId"].asText() shouldBe first.body!!["jobId"].asText()
        start(accountant, template(partner, "vat_monthly")["id"].asText(), "2031-03-10").code shouldBe "not_on_demand"
        start(partner(newFirm()), formation, "2031-03-10").status shouldBe 404
    }

    @Test
    fun `the document list is sent once until it is cancelled, and only for a job of a template with one`() {
        val firm = newFirm()
        val partner = partner(firm)
        seed(partner, "company_formation").status shouldBe 201
        val jobId = start(partner, template(partner, "company_formation")["id"].asText(), "2031-05-05").body!!["jobId"].asText()
        val sent = post("jobs/$jobId/document-request", partner, mapOf("due" to "2031-05-10"))
        sent.status shouldBe 201
        sent.body!!["data"]["due"].asText() shouldBe "2031-05-10"
        sent.body!!["status"]["key"].asText() shouldBe "sent"
        post("jobs/$jobId/document-request", partner, emptyMap<String, Any>()).code shouldBe "already_requested"
        move("requests/${sent.id}", partner, sent.ifMatch(), "cancelled").status shouldBe 200
        post("jobs/$jobId/document-request", partner, emptyMap<String, Any>()).status shouldBe 201
        post("jobs/${newJob(partner).id}/document-request", partner, emptyMap<String, Any>()).code shouldBe "no_request_list"
        post("jobs/$jobId/document-request", partner(newFirm()), emptyMap<String, Any>()).status shouldBe 404
    }

    @Test
    fun `generation uses the awaited rule as soon as a pack holds it and leaves on-demand templates alone`() {
        val firm = newFirm()
        val partner = partner(firm)
        seed(partner, "vies_monthly", "certificates").status shouldBe 201
        val engagement = mapOf("serviceKey" to "vies_monthly", "period" to "2040-01", "engagementId" to someone())
        newJob(partner, extra = engagement)
        newJob(partner, extra = mapOf("serviceKey" to "certificates", "engagementId" to someone()))
        rulePacks.byYear[2040] = listOf(RuleDeadline("vies_declaration_monthly", emptySet(), "2040-02", LocalDate.parse("2040-03-16")))
        val run = post("job-templates/generate?asOf=2040-03-01", partner, emptyMap<String, Any>())
        run.body!!["templates"].asInt() shouldBe 1
        run.body!!["created"].asInt() shouldBe 1
        val job = get("jobs?period=2040-02", partner).body!!["items"].single()["data"]
        job["due"].asText() shouldBe "2040-03-16"
    }

    @Test
    fun `an on-demand template takes no lead days`() {
        val body = mapOf("name" to "Certificate", "serviceKey" to "certificates", "recurrence" to "event", "dueDaysAfterPeriod" to 5)
        val partner = partner(newFirm())
        create("job-templates", partner, body).body!!["data"].has("leadDays") shouldBe false
        create("job-templates", partner, body + ("leadDays" to 5)).body!!["errors"][0]["field"].asText() shouldBe "leadDays"
    }
}
