package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The service catalogue: firm-wide records written with `firm.manage`, unique keys, retire and offer again. */
class ServiceCatalogueTest : PracticeTestBase() {
    @Test
    fun `a partner adds a service, every member reads it, only firm managers change it`() {
        val firm = newFirm()
        val partner = partner(firm)
        val created =
            create(
                "services",
                partner,
                mapOf("key" to "vat_monthly", "name" to "Monthly VAT return", "recurrence" to "monthly", "defaultFee" to fee("120.00")),
            )
        created.status shouldBe 201
        created.body!!["type"].asText() shouldBe "service"
        created.body!!["status"]["key"].asText() shouldBe "live"
        created.body!!["data"]["defaultFee"]["amount"].asText() shouldBe "120.00"
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("retire", "edit", "delete")
        created.body!!["links"]["self"].asText() shouldBe "/v1/services/${created.id}"

        val accountant = accountant(firm)
        get("services/${created.id}", accountant).run {
            status shouldBe 200
            body!!["actions"].size() shouldBe 0
        }
        create("services", accountant, mapOf("key" to "payroll", "name" to "Payroll")).run {
            status shouldBe 403
            code shouldBe "partner_only"
        }
        patch("services/${created.id}", accountant, created.ifMatch(), mapOf("name" to "x")).code shouldBe "partner_only"
        move("services/${created.id}", member(firm, "reception"), created.ifMatch(), "retired").code shouldBe "partner_only"
        get("services?q=vat", accountant).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(created.id)
    }

    @Test
    fun `the key is unique in the firm and never changes`() {
        val firm = newFirm()
        val partner = partner(firm)
        val first = service(partner, "bookkeeping")
        create("services", partner, mapOf("key" to "bookkeeping", "name" to "Again")).run {
            status shouldBe 409
            code shouldBe "duplicate"
        }
        service(partner(newFirm()), "bookkeeping").status shouldBe 201
        patch("services/${first.id}", partner, first.ifMatch(), mapOf("key" to "books")).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "key"
            body!!["errors"][0]["code"].asText() shouldBe "immutable"
        }
        create("services", partner, mapOf("key" to "Bad Key", "name" to "x")).code shouldBe "validation_failed"
        create("services", partner, mapOf("key" to "fee_bad", "name" to "x", "defaultFee" to fee("1.234"))).run {
            body!!["errors"][0]["field"].asText() shouldBe "defaultFee.amount"
        }
    }

    @Test
    fun `a service is retired and offered again, and one with engagements is not deleted`() {
        val firm = newFirm()
        val partner = partner(firm)
        val svc = service(partner, "payroll")
        val retired = move("services/${svc.id}", partner, svc.ifMatch(), "retired")
        retired.body!!["status"]["key"].asText() shouldBe "retired"
        retired.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("offer", "edit", "delete")
        move("services/${svc.id}", partner, svc.ifMatch(), "live").code shouldBe "record_changed"
        val live = move("services/${svc.id}", partner, retired.ifMatch(), "live")
        live.body!!["status"]["key"].asText() shouldBe "live"
        get("services/${svc.id}/history", partner).body!!["items"].map { it["kind"].asText() } shouldContainExactly
            listOf("transition", "transition", "created")

        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val engagement =
            create(
                "engagements",
                partner,
                mapOf(
                    "entityId" to entity.id,
                    "serviceKey" to "payroll",
                    "from" to "2026-01-01",
                    "fee" to fee("80.00"),
                ),
            )
        engagement.status shouldBe 201
        delete("services/${svc.id}", partner, live.ifMatch()).run {
            status shouldBe 409
            code shouldBe "delete_not_allowed"
            body!!["reason"].asText() shouldBe "has_engagements"
        }
        val unused = service(partner, "one_off_help", "none")
        delete("services/${unused.id}", partner, unused.ifMatch()).status shouldBe 204
    }

    @Test
    fun `another firm's service does not exist, and a retried create returns the first`() {
        val partner = partner(newFirm())
        val key = someone()
        val body = mapOf("key" to "annual_accounts", "name" to "Annual accounts", "recurrence" to "yearly")
        val first = create("services", partner, body, key)
        create("services", partner, body, key).id shouldBe first.id
        get("services", partner).body!!["items"].size() shouldBe 1
        val stranger = partner(newFirm())
        get("services/${first.id}", stranger).status shouldBe 404
        patch("services/${first.id}", stranger, first.ifMatch(), mapOf("name" to "x")).status shouldBe 404
        get("services", stranger).body!!["items"].size() shouldBe 0
    }
}
