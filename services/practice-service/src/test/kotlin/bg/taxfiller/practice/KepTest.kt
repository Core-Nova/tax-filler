package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.ZoneOffset

/** The KEP register: one certificate per holder, renewal with a later expiry, expiry lists and access. */
class KepTest : PracticeTestBase() {
    private fun today(): LocalDate = LocalDate.now(ZoneOffset.UTC)

    @Test
    fun `a member's certificate is ordered and installed again with a later expiry`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val expires = today().plusDays(20).toString()
        val created =
            create(
                "keps",
                partner,
                mapOf(
                    "holderId" to accountant.sub,
                    "provider" to "Example Trust Services",
                    "expiresOn" to expires,
                ),
            )
        created.status shouldBe 201
        created.body!!["data"]["holderKind"].asText() shouldBe "member"
        created.body!!["status"]["key"].asText() shouldBe "valid"
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("order", "edit", "delete")
        create("keps", partner, mapOf("holderId" to accountant.sub, "expiresOn" to expires)).code shouldBe "duplicate"
        patch(
            "keps/${created.id}",
            partner,
            created.ifMatch(),
            mapOf("holderId" to someone()),
        ).body!!["errors"][0]["code"].asText() shouldBe
            "immutable"
        patch(
            "keps/${created.id}",
            partner,
            created.ifMatch(),
            mapOf("holderKind" to "contact"),
        ).body!!["errors"][0]["field"].asText() shouldBe
            "holderKind"

        val ordered = move("keps/${created.id}", accountant, created.ifMatch(), "ordered")
        ordered.body!!["status"]["tone"].asText() shouldBe "warning"
        ordered.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("install", "edit", "delete")
        move("keps/${created.id}", accountant, ordered.ifMatch(), "valid").body!!["errors"][0]["code"].asText() shouldBe "required"
        move("keps/${created.id}", accountant, ordered.ifMatch(), "valid", mapOf("expiresOn" to expires))
            .body!!["errors"][0]["code"]
            .asText() shouldBe "not_later"
        move("keps/${created.id}", accountant, created.ifMatch(), "valid", mapOf("expiresOn" to "2030-01-01")).code shouldBe
            "record_changed"
        val installed = move("keps/${created.id}", accountant, ordered.ifMatch(), "valid", mapOf("expiresOn" to "2029-08-14"))
        installed.body!!["data"]["expiresOn"].asText() shouldBe "2029-08-14"
        get("keps/${created.id}/history", partner).body!!["items"].map { it["kind"].asText() } shouldContainExactly
            listOf("transition", "transition", "created")
        val key = someone()
        val other = member(firm, "assistant")
        val first = create("keps", partner, mapOf("holderId" to other.sub, "expiresOn" to "2027-01-01"), key)
        create("keps", partner, mapOf("holderId" to other.sub, "expiresOn" to "2027-01-01"), key).id shouldBe first.id
        delete("keps/${first.id}", partner, first.ifMatch()).status shouldBe 204
    }

    @Test
    fun `the register lists by holder and by what expires within a number of days`() {
        val firm = newFirm()
        val partner = partner(firm)
        val soon = create("keps", partner, mapOf("holderId" to someone(), "expiresOn" to today().plusDays(5).toString()))
        val past = create("keps", partner, mapOf("holderId" to someone(), "expiresOn" to today().minusDays(1).toString()))
        val later = create("keps", partner, mapOf("holderId" to someone(), "expiresOn" to today().plusDays(400).toString()))
        get("keps?expiringWithin=30&sort=expiresOn", partner).body!!["items"].map { it["id"].asText() } shouldContainExactly
            listOf(past.id, soon.id)
        get("keps?expiringWithin=0", partner).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(past.id)
        get("keps?sort=-expiresOn", partner).body!!["items"].map { it["id"].asText() } shouldContainExactly
            listOf(later.id, soon.id, past.id)
        val holder = later.body!!["data"]["holderId"].asText()
        get("keps?holder=$holder", partner).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(later.id)
        get("keps?expiringWithin=4000", partner).body!!["errors"][0]["code"].asText() shouldBe "out_of_range"
        get("keps?status=valid", partner).body!!["counts"]["valid"].asInt() shouldBe 3
    }

    @Test
    fun `a contact's certificate belongs to the contact's client, so a restricted client hides it`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val contact = contactOf(partner, client.id)
        val created = create("keps", partner, mapOf("holderId" to contact.id, "holderKind" to "contact", "expiresOn" to "2027-06-30"))
        created.status shouldBe 201
        create("keps", partner, mapOf("holderId" to someone(), "holderKind" to "contact", "expiresOn" to "2027-06-30"))
            .body!!["errors"][0]["field"]
            .asText() shouldBe "holderId"
        val reception = member(firm, "reception")
        create("keps", reception, mapOf("holderId" to reception.sub, "expiresOn" to "2027-06-30")).code shouldBe "permission_missing"
        move("keps/${created.id}", reception, created.ifMatch(), "ordered").code shouldBe "permission_missing"
        delete("keps/${created.id}", reception, created.ifMatch()).code shouldBe "permission_missing"
        val outsider = accountant(firm)
        get("keps/${created.id}", outsider).status shouldBe 200
        create("assignments", partner, mapOf("clientId" to client.id, "leadId" to partner.sub, "restricted" to true)).status shouldBe 201
        get("keps/${created.id}", outsider).status shouldBe 404
        get("keps", outsider).body!!["items"].size() shouldBe 0
        get("keps/${created.id}", partner).status shouldBe 200
        get("keps/${created.id}", partner(newFirm())).status shouldBe 404
    }
}
