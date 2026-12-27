package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** TX04: the ready-made services, adding them to a firm, the suggestions for a client and the wider fee units end to end. */
class ServiceCatalogueSeedTest : PracticeTestBase() {
    private fun seed(
        who: Member,
        vararg keys: String,
    ) = create("services/seed", who, mapOf("keys" to keys.toList()))

    @Test
    fun `the catalogue is filtered by group and text and says what the firm has`() {
        val partner = partner(newFirm())
        service(partner, "vat_monthly")
        val all = get("service-catalogue", accountant(partner.firm)).body!!
        all["country"].asText() shouldBe "BG"
        all["items"].size() shouldBe 60
        all["groups"].sumOf { it["count"].asInt() } shouldBe 60
        val vat = get("service-catalogue?group=vat&q=vies", partner).body!!
        vat["items"].map { it["key"].asText() } shouldContainExactly listOf("vies_monthly")
        val own = get("service-catalogue?q=vat_monthly", partner).body!!["items"][0]
        own["firmService"]["status"].asText() shouldBe "live"
        get("service-catalogue?group=nope", partner).body!!["errors"][0]["field"].asText() shouldBe "group"
        val detail = get("service-catalogue/payroll", partner).body!!
        detail["dueRule"].asText() shouldBe "declaration_1_monthly"
        detail["documents"].map { it["type"].asText() } shouldContain "timesheet"
        detail["service"].has("firmService") shouldBe false
        get("service-catalogue/nope", partner).status shouldBe 404
    }

    @Test
    fun `chosen services are added once, without a fee, and only by firm managers`() {
        val firm = newFirm()
        val partner = partner(firm)
        service(partner, "payroll")
        seed(accountant(firm), "vat_monthly").code shouldBe "partner_only"
        val made = seed(partner, "vat_monthly", "payroll", "company_formation", "vat_monthly")
        made.status shouldBe 201
        made.body!!["created"].map { it["key"].asText() } shouldContainExactly listOf("vat_monthly", "company_formation")
        made.body!!["skipped"].map { it.asText() } shouldContainExactly listOf("payroll")
        val vat = get("services/${made.body!!["created"][0]["id"].asText()}", partner).body!!["data"]
        vat["name"].asText() shouldBe "Месечно ДДС обслужване"
        vat["recurrence"].asText() shouldBe "monthly"
        vat.has("defaultFee") shouldBe false
        get("services/${made.body!!["created"][1]["id"].asText()}", partner).body!!["data"]["recurrence"].asText() shouldBe "none"
        seed(partner, "vat_monthly", "company_formation").body!!["created"].size() shouldBe 0
        seed(partner, "vies_monthly", "nope").run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "keys[1]"
        }
        get("services?q=vies", partner).body!!["items"].size() shouldBe 0
        create("services/seed", partner, mapOf("keys" to emptyList<String>())).status shouldBe 400
    }

    @Test
    fun `suggestions follow the entity's facts and leave out what it is engaged for`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val body = mapOf("clientId" to client.id, "name" to "Example Ltd", "entityKind" to "company", "vatRegistered" to true)
        val entity = create("entities", partner, body)
        val path = "clients/${client.id}/service-suggestions"
        val first = get(path, partner).body!!
        first["items"].map { it["serviceKey"].asText() } shouldContain "vat_monthly"
        first["items"].map { it["serviceKey"].asText() } shouldNotContain "payroll"
        first["missingFacts"].map { it["fact"].asText() } shouldContainExactly listOf("employees")
        patch("entities/${entity.id}", partner, entity.ifMatch(), mapOf("employees" to 4)).status shouldBe 200
        seed(partner, "vat_monthly").status shouldBe 201
        val engagement = mapOf("entityId" to entity.id, "serviceKey" to "vat_monthly", "from" to "2026-01-01", "fee" to fee("90.00"))
        create("engagements", partner, engagement).status shouldBe 201
        val second = get(path, partner).body!!
        second["items"].map { it["serviceKey"].asText() } shouldContain "payroll"
        second["items"].map { it["serviceKey"].asText() } shouldNotContain "vat_monthly"
        second["missingFacts"].size() shouldBe 0
        get(path, partner(newFirm())).status shouldBe 404
    }

    @Test
    fun `a line's unit and terms reach the engagement a signed proposal makes`() {
        val firm = newFirm()
        val partner = partner(firm)
        seed(partner, "payroll", "bank_credit_file").status shouldBe 201
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val signer = contactOf(partner, client.id)
        val lines =
            listOf(
                mapOf(
                    "serviceKey" to "payroll",
                    "from" to "2026-02-01",
                    "fee" to fee("12.00"),
                    "feeUnit" to "per_employee",
                    "minimumFee" to fee("40.00"),
                ),
                mapOf(
                    "serviceKey" to "bank_credit_file",
                    "from" to "2026-02-01",
                    "fee" to fee("0.00"),
                    "feeUnit" to "percentage",
                    "percent" to "1.50",
                ),
            )
        val body = mapOf("clientId" to client.id, "entityId" to entity.id, "recipientId" to signer.id, "title" to "Offer", "lines" to lines)
        val draft = create("proposals", partner, body)
        draft.status shouldBe 201
        draft.body!!["data"].has("total") shouldBe false
        send(draft.id, partner, draft.ifMatch()).status shouldBe 200
        val signed =
            mapOf(
                "eventId" to someone(),
                "outcome" to "signed",
                "occurredAt" to "2026-03-15T10:00:00Z",
                "signedDocumentRef" to "ref-1",
            )
        signCallback(draft.id, signed).status shouldBe 204
        val made =
            get(
                "engagements?client=${client.id}",
                partner,
            ).body!!["items"].map { it["data"] }.associateBy { it["serviceKey"].asText() }
        made.getValue("payroll")["feeUnit"].asText() shouldBe "per_employee"
        made.getValue("payroll")["minimumFee"]["amount"].asText() shouldBe "40.00"
        made.getValue("bank_credit_file")["percent"].asText() shouldBe "1.50"
        made.getValue("bank_credit_file")["fee"]["amount"].asText() shouldBe "0.00"
    }
}
