package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.ZoneOffset

/** Powers of attorney: the lifecycle with its dates, the signed event, expiry lists, locks and access. */
class PoaTest : PracticeTestBase() {
    private fun poa(
        clientId: String,
        entityId: String,
        extra: Map<String, Any?> = emptyMap(),
    ) = mapOf("clientId" to clientId, "entityId" to entityId, "scope" to "tax_authority") + extra

    private fun today(): LocalDate = LocalDate.now(ZoneOffset.UTC)

    @Test
    fun `a power of attorney goes from draft to signed, registered, renewed and revoked, with its dates and history`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val client = newClient(partner, "Example Secret Name")
        val entity = entityOf(partner, client.id)
        val created = create("poas", accountant, poa(client.id, entity.id, mapOf("expiresOn" to "2027-12-31")))
        created.status shouldBe 201
        created.body!!["type"].asText() shouldBe "poa"
        created.body!!["status"]["key"].asText() shouldBe "draft"
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("send", "edit", "delete")
        created.body!!["links"]["self"].asText() shouldBe "/v1/poas/${created.id}"

        val signing = move("poas/${created.id}", accountant, created.ifMatch(), "signing")
        signing.body!!["status"]["tone"].asText() shouldBe "warning"
        move("poas/${created.id}", accountant, created.ifMatch(), "signed").code shouldBe "record_changed"
        move("poas/${created.id}", accountant, signing.ifMatch(), "active").code shouldBe "transition_not_allowed"
        move("poas/${created.id}", accountant, signing.ifMatch(), "signed", mapOf("signedOn" to "yesterday")).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "signedOn"
        }
        val signed = move("poas/${created.id}", accountant, signing.ifMatch(), "signed", mapOf("signedOn" to "2026-12-01"))
        signed.body!!["data"]["signedOn"].asText() shouldBe "2026-12-01"
        val event = outboxWhere(PracticeEvents.POA_SIGNED, "poaId", created.id).single()
        event["clientId"].asText() shouldBe client.id
        event["actorId"].asText() shouldBe accountant.sub
        event.toString() shouldNotContain "Example Secret Name"

        val active = move("poas/${created.id}", accountant, signed.ifMatch(), "active")
        active.body!!["data"]["registeredOn"].asText() shouldBe today().toString()
        val renewing = move("poas/${created.id}", accountant, active.ifMatch(), "renewing")
        val renewed =
            move(
                "poas/${created.id}",
                accountant,
                renewing.ifMatch(),
                "active",
                mapOf(
                    "signedOn" to "2027-11-01",
                    "expiresOn" to "2029-12-31",
                ),
            )
        renewed.body!!["data"]["expiresOn"].asText() shouldBe "2029-12-31"
        renewed.body!!["data"]["signedOn"].asText() shouldBe "2027-11-01"
        outboxWhere(PracticeEvents.POA_SIGNED, "poaId", created.id).size shouldBe 1

        val revoked = move("poas/${created.id}", accountant, renewed.ifMatch(), "revoked")
        delete("poas/${created.id}", accountant, revoked.ifMatch()).run {
            status shouldBe 409
            code shouldBe "delete_not_allowed"
            body!!["reason"].asText() shouldBe "not_draft"
        }
        val again = move("poas/${created.id}", accountant, revoked.ifMatch(), "draft")
        get("poas/${created.id}/history", accountant).body!!["items"].map { it["to"]?.asText() ?: it["kind"].asText() } shouldContainExactly
            listOf("draft", "revoked", "active", "renewing", "active", "signed", "signing", "created")
        delete("poas/${created.id}", accountant, again.ifMatch()).status shouldBe 204
        get("poas/${created.id}", accountant).status shouldBe 404
    }

    @Test
    fun `dates are checked, and the list finds what expires within a number of days`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val otherEntity = entityOf(partner, newClient(partner).id)
        create("poas", partner, poa(client.id, entity.id, mapOf("signedOn" to "2026-05-01", "expiresOn" to "2026-04-01"))).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "expiresOn"
            body!!["errors"][0]["code"].asText() shouldBe "before_signed"
        }
        create("poas", partner, poa(client.id, otherEntity.id)).body!!["errors"][0]["field"].asText() shouldBe "entityId"
        create("poas", partner, poa(client.id, entity.id, mapOf("scope" to "anything"))).body!!["errors"][0]["field"].asText() shouldBe
            "scope"

        val soon = create("poas", partner, poa(client.id, entity.id, mapOf("expiresOn" to today().plusDays(10).toString())))
        val gone = create("poas", partner, poa(client.id, entity.id, mapOf("expiresOn" to today().minusDays(3).toString())))
        val later = create("poas", partner, poa(client.id, entity.id, mapOf("expiresOn" to today().plusDays(200).toString())))
        create("poas", partner, poa(client.id, entity.id)).status shouldBe 201
        get("poas?expiringWithin=30&sort=expiresOn", partner).body!!["items"].map { it["id"].asText() } shouldContainExactly
            listOf(gone.id, soon.id)
        get(
            "poas?expiringWithin=365&sort=-expiresOn&entity=${entity.id}",
            partner,
        ).body!!["items"].map { it["id"].asText() } shouldContainExactly
            listOf(later.id, soon.id, gone.id)
        get("poas?client=${client.id}", partner).body!!["counts"]["draft"].asInt() shouldBe 4
        get("poas?expiringWithin=-1", partner).body!!["errors"][0]["field"].asText() shouldBe "expiringWithin"
        get("poas?sort=nothing", partner).body!!["errors"][0]["field"].asText() shouldBe "sort"
        get("entities?sort=expiresOn", partner).body!!["errors"][0]["field"].asText() shouldBe "sort"
    }

    @Test
    fun `access - roles without poa write, another firm, a restricted client, retries and a former client's lock`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val key = someone()
        val created = create("poas", partner, poa(client.id, entity.id), key)
        create("poas", partner, poa(client.id, entity.id), key).id shouldBe created.id
        get("poas?client=${client.id}", partner).body!!["items"].size() shouldBe 1

        val reception = member(firm, "reception")
        create("poas", reception, poa(client.id, entity.id)).code shouldBe "permission_missing"
        move("poas/${created.id}", member(firm, "assistant"), created.ifMatch(), "signing").code shouldBe "permission_missing"
        patch("poas/${created.id}", reception, created.ifMatch(), mapOf("expiresOn" to "2030-01-01")).code shouldBe "permission_missing"
        get("poas/${created.id}", reception).body!!["actions"].size() shouldBe 0
        get("poas/${created.id}", partner(newFirm())).status shouldBe 404
        patch("poas/${created.id}", partner, null, mapOf("expiresOn" to "2030-01-01")).status shouldBe 428

        val outsider = accountant(firm)
        create("assignments", partner, mapOf("clientId" to client.id, "leadId" to partner.sub, "restricted" to true)).status shouldBe 201
        get("poas/${created.id}", outsider).status shouldBe 404
        get("poas/${created.id}/history", outsider).status shouldBe 404
        get("poas", outsider).body!!["items"].size() shouldBe 0
        create("poas", outsider, poa(client.id, entity.id)).body!!["errors"][0]["field"].asText() shouldBe "clientId"

        makeActiveClient(firm, client.id)
        val group = get("clients/${client.id}", partner)
        val leaving = move("clients/${client.id}", partner, group.ifMatch(), "leaving", mapOf("handoverDate" to "2026-12-31"))
        move("clients/${client.id}", partner, leaving.ifMatch(), "former").status shouldBe 200
        patch("poas/${created.id}", partner, created.ifMatch(), mapOf("expiresOn" to "2030-01-01")).run {
            status shouldBe 409
            body!!["lockReason"].asText() shouldBe "client_former"
        }
        move("poas/${created.id}", partner, created.ifMatch(), "signing").code shouldBe "record_locked"
    }
}
