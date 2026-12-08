package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** Engagements: entity x service x period x fee, the prospect becoming a client, ending, events and access. */
class EngagementTest : PracticeTestBase() {
    private fun engagement(
        entityId: String,
        serviceKey: String = "vat_monthly",
        from: String = "2026-03-01",
        fee: Map<String, String> = fee("150.00"),
    ) = mapOf("entityId" to entityId, "serviceKey" to serviceKey, "from" to from, "fee" to fee, "feeUnit" to "per_period")

    @Test
    fun `an engagement starts a prospect as a client and is announced with its period`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        service(partner, "vat_monthly")
        val client = newClient(partner)
        val entity = entityOf(accountant, client.id)
        val created = create("engagements", accountant, engagement(entity.id) + ("proposalId" to someone()))
        created.status shouldBe 201
        created.body!!["status"]["key"].asText() shouldBe "active"
        created.body!!["data"].has("proposalId") shouldBe false
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("end", "edit", "delete")

        val now = get("clients/${client.id}", partner)
        now.body!!["status"]["key"].asText() shouldBe "client"
        get("clients/${client.id}/history", partner).body!!["items"][0].run {
            this["from"].asText() shouldBe "prospect"
            this["to"].asText() shouldBe "client"
            this["actorId"].asText() shouldBe accountant.sub
        }
        val status = outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, client.id).single()
        status["actorId"].asText() shouldBe accountant.sub
        val started = outboxWhere(PracticeEvents.ENGAGEMENT_CREATED, "engagementId", created.id).single()
        started["entityId"].asText() shouldBe entity.id
        started["serviceKey"].asText() shouldBe "vat_monthly"
        started["period"].asText() shouldBe "2026-03"
        started.has("fee") shouldBe false

        create("engagements", accountant, engagement(entity.id, from = "2026-04-01")).status shouldBe 201
        outboxEvents(PracticeEvents.CLIENT_STATUS_CHANGED, client.id).size shouldBe 1
        get("engagements?client=${client.id}", accountant).body!!["items"].size() shouldBe 2
        get("engagements?entity=${entity.id}&status=active", accountant).body!!["counts"]["active"].asInt() shouldBe 2
    }

    @Test
    fun `the service must be offered, the fee in the year's currency, the dates in order`() {
        val firm = newFirm()
        val partner = partner(firm)
        val svc = service(partner, "vat_monthly")
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        create("engagements", partner, engagement(entity.id, fee = fee("150.00", "BGN"))).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "fee.currency"
            body!!["errors"][0]["code"].asText() shouldBe "wrong_currency"
        }
        create("engagements", partner, engagement(entity.id, from = "2025-03-01", fee = fee("150.00", "BGN"))).status shouldBe 201
        create("engagements", partner, engagement(entity.id) + ("to" to "2026-01-01")).body!!["errors"][0]["field"].asText() shouldBe "to"
        create("engagements", partner, engagement(entity.id, serviceKey = "unknown_one")).body!!["errors"][0]["field"].asText() shouldBe
            "serviceKey"
        create("engagements", partner, engagement(UUID.randomUUID().toString())).body!!["errors"][0]["field"].asText() shouldBe "entityId"
        move("services/${svc.id}", partner, svc.ifMatch(), "retired").status shouldBe 200
        create("engagements", partner, engagement(entity.id)).body!!["errors"][0]["code"].asText() shouldBe "retired"
    }

    @Test
    fun `ending takes an end date, entity and service never change, and an edit needs the version read`() {
        val firm = newFirm()
        val partner = partner(firm)
        service(partner, "payroll", "quarterly")
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val other = entityOf(partner, client.id)
        val created = create("engagements", partner, engagement(entity.id, serviceKey = "payroll"))
        patch(
            "engagements/${created.id}",
            partner,
            created.ifMatch(),
            mapOf("entityId" to other.id),
        ).body!!["errors"][0]["code"].asText() shouldBe
            "immutable"
        val edited = patch("engagements/${created.id}", partner, created.ifMatch(), mapOf("fee" to fee("170.00")))
        edited.body!!["data"]["fee"]["amount"].asText() shouldBe "170.00"
        patch("engagements/${created.id}", partner, created.ifMatch(), mapOf("fee" to fee("1.00"))).code shouldBe "record_changed"
        move("engagements/${created.id}", partner, edited.ifMatch(), "ended", mapOf("endDate" to "2026-01-31")).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "endDate"
        }
        val ended = move("engagements/${created.id}", partner, edited.ifMatch(), "ended", mapOf("endDate" to "2026-06-30"))
        ended.body!!["status"]["key"].asText() shouldBe "ended"
        ended.body!!["data"]["to"].asText() shouldBe "2026-06-30"
        move("engagements/${created.id}", partner, ended.ifMatch(), "active").code shouldBe "transition_not_allowed"
        outboxWhere(PracticeEvents.ENGAGEMENT_ENDED, "engagementId", created.id).single()["period"].asText() shouldBe "2026-Q2"
        outboxWhere(PracticeEvents.ENGAGEMENT_CREATED, "engagementId", created.id).single()["period"].asText() shouldBe "2026-Q1"
        get("engagements/${created.id}/history", partner).body!!["items"].map { it["kind"].asText() } shouldContainExactly
            listOf("transition", "edited", "created")
    }

    @Test
    fun `deleting an active engagement announces its end in the current period`() {
        val firm = newFirm()
        val partner = partner(firm)
        service(partner, "vat_monthly")
        val entity = entityOf(partner, newClient(partner).id)
        val created = create("engagements", partner, engagement(entity.id))
        delete("engagements/${created.id}", partner, created.ifMatch()).status shouldBe 204
        val today = LocalDate.now(ZoneOffset.UTC)
        outboxWhere(PracticeEvents.ENGAGEMENT_ENDED, "engagementId", created.id).single()["period"].asText() shouldBe
            "%d-%02d".format(today.year, today.monthValue)
        get("engagements/${created.id}", partner).status shouldBe 404
    }

    @Test
    fun `access - another firm, a restricted client and a role without client write`() {
        val firm = newFirm()
        val partner = partner(firm)
        service(partner, "vat_monthly")
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val created = create("engagements", partner, engagement(entity.id))
        val assistant = member(firm, "assistant")
        create("engagements", assistant, engagement(entity.id)).code shouldBe "permission_missing"
        move("engagements/${created.id}", member(firm, "reception"), created.ifMatch(), "ended").code shouldBe "permission_missing"
        get("engagements/${created.id}", member(firm, "reception")).body!!["actions"].size() shouldBe 0
        val outsider = accountant(firm)
        create("assignments", partner, mapOf("clientId" to client.id, "leadId" to partner.sub, "restricted" to true)).status shouldBe 201
        get("engagements/${created.id}", outsider).status shouldBe 404
        get("engagements", outsider).body!!["items"].size() shouldBe 0
        create("engagements", outsider, engagement(entity.id)).body!!["errors"][0]["field"].asText() shouldBe "entityId"
        get("engagements/${created.id}", partner(newFirm())).status shouldBe 404
        val key = someone()
        val first = create("engagements", partner, engagement(entity.id, from = "2026-05-01"), key)
        create("engagements", partner, engagement(entity.id, from = "2026-05-01"), key).id shouldBe first.id
    }
}
