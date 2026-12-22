package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** Entities, contacts and pinned facts: references within one client group, transitions, deletes and the former lock. */
class ChildRecordsTest : PracticeTestBase() {
    private fun entity(
        who: Member,
        clientId: String,
        name: String = "Example Ltd",
    ) = create("entities", who, mapOf("clientId" to clientId, "name" to name, "entityKind" to "company", "registerId" to "000000000"))

    @Test
    fun `an entity belongs to a client of the firm and moves between active, dormant and closed`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = newClient(partner(firm))
        entity(accountant, UUID.randomUUID().toString()).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "clientId"
            body!!["errors"][0]["code"].asText() shouldBe "not_found"
        }
        val created = entity(accountant, client.id)
        created.status shouldBe 201
        created.body!!["status"]["key"].asText() shouldBe "active"
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("dormant", "close", "edit", "delete")
        val dormant = move("entities/${created.id}", accountant, created.ifMatch(), "dormant")
        dormant.body!!["status"]["tone"].asText() shouldBe "info"
        val closed = move("entities/${dormant.id}", accountant, dormant.ifMatch(), "closed")
        move("entities/${closed.id}", accountant, closed.ifMatch(), "dormant").code shouldBe "transition_not_allowed"
        move("entities/${closed.id}", accountant, closed.ifMatch(), "active").body!!["status"]["key"].asText() shouldBe "active"
        get("entities?client=${client.id}&status=active", accountant).body!!["items"].size() shouldBe 1
        get("entities?q=000000000", accountant).body!!["items"].size() shouldBe 1
        move("entities/${created.id}", member(firm, "read-only"), "\"4\"", "dormant").code shouldBe "permission_missing"
    }

    @Test
    fun `contact roles name entities of the same client, and an entity in use is not deleted`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = newClient(partner(firm))
        val otherClient = newClient(partner(firm))
        val company = entity(accountant, client.id)
        val foreign = entity(accountant, otherClient.id)
        val badRole =
            mapOf(
                "clientId" to client.id,
                "name" to "Example Person",
                "roles" to listOf(mapOf("entityId" to foreign.id, "role" to "director")),
            )
        create("contacts", accountant, badRole).body!!["errors"][0]["field"].asText() shouldBe "roles[0].entityId"
        create("contacts", accountant, badRole + ("roles" to listOf(mapOf("role" to "mayor")))).code shouldBe "validation_failed"
        val roles = listOf(mapOf("entityId" to company.id, "role" to "director"), mapOf("role" to "billing"))
        val contact =
            create(
                "contacts",
                accountant,
                mapOf(
                    "clientId" to client.id,
                    "name" to "Example Person",
                    "email" to "person@example.test",
                    "language" to "en",
                    "roles" to roles,
                ),
            )
        contact.status shouldBe 201
        contact.body!!["data"]["roles"].size() shouldBe 2
        get("contacts?entity=${company.id}", accountant).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(contact.id)
        get("contacts?entity=${foreign.id}", accountant).body!!["items"].size() shouldBe 0

        delete("entities/${company.id}", accountant, company.ifMatch()).run {
            status shouldBe 409
            code shouldBe "delete_not_allowed"
            body!!["reason"].asText() shouldBe "has_contacts"
        }
        val inactive = move("contacts/${contact.id}", accountant, contact.ifMatch(), "inactive")
        inactive.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("activate", "edit", "delete")
        delete("contacts/${contact.id}", accountant, contact.ifMatch()).code shouldBe "record_changed"
        delete("contacts/${contact.id}", accountant, inactive.ifMatch()).status shouldBe 204
        delete("entities/${company.id}", accountant, null).status shouldBe 428
        delete("entities/${company.id}", accountant, company.ifMatch()).status shouldBe 204
        get("entities/${company.id}", accountant).status shouldBe 404
        get("entities/${company.id}/history", accountant).status shouldBe 404
    }

    @Test
    fun `a fact is pinned by the caller, stays pinned and holds its entity`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = newClient(partner(firm))
        val company = entity(accountant, client.id)
        val fact =
            create(
                "facts",
                accountant,
                mapOf(
                    "clientId" to client.id,
                    "entityId" to company.id,
                    "text" to "Prefers e-mail",
                    "pinnedBy" to someone(),
                ),
            )
        fact.status shouldBe 201
        fact.body!!["status"]["key"].asText() shouldBe "pinned"
        fact.body!!["data"]["pinnedBy"].asText() shouldBe accountant.sub
        fact.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("edit", "delete")
        move("facts/${fact.id}", accountant, fact.ifMatch(), "archived").code shouldBe "transition_not_allowed"
        val edited = patch("facts/${fact.id}", partner(firm), fact.ifMatch(), mapOf("text" to "Prefers the phone"))
        edited.body!!["data"]["pinnedBy"].asText() shouldBe accountant.sub
        get("facts?client=${client.id}&q=phone", accountant).body!!["items"].size() shouldBe 1
        delete("entities/${company.id}", accountant, company.ifMatch()).body!!["reason"].asText() shouldBe "has_facts"
        patch("facts/${fact.id}", accountant, edited.ifMatch(), mapOf("entityId" to UUID.randomUUID().toString())).run {
            status shouldBe 400
            body!!["errors"][0]["field"].asText() shouldBe "entityId"
        }
    }

    @Test
    fun `the records of a former client are locked with it`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val company = entity(partner, client.id)
        makeActiveClient(firm, client.id)
        val active = get("clients/${client.id}", partner)
        val leaving = move("clients/${client.id}", partner, active.ifMatch(), "leaving", mapOf("handoverDate" to "2026-12-31"))
        move("clients/${client.id}", partner, leaving.ifMatch(), "former").status shouldBe 200

        val locked = get("entities/${company.id}", partner)
        locked.body!!["lock"]["reason"].asText() shouldBe "client_former"
        locked.body!!["actions"].size() shouldBe 0
        patch("entities/${company.id}", partner, locked.ifMatch(), mapOf("name" to "Renamed Ltd")).body!!["lockReason"].asText() shouldBe
            "client_former"
        move("entities/${company.id}", partner, locked.ifMatch(), "dormant").code shouldBe "record_locked"
        delete("entities/${company.id}", partner, locked.ifMatch()).code shouldBe "record_locked"
        entity(partner, client.id).code shouldBe "record_locked"
    }

    @Test
    fun `an entity keeps a size class with its date, and refuses one that is unknown, undated or in the future`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = newClient(partner(firm))
        val base = mapOf("clientId" to client.id, "name" to "Example Ltd", "entityKind" to "company")
        val asOf = LocalDate.now(ZoneOffset.UTC).minusYears(1).toString()
        val plain = create("entities", accountant, base)
        plain.status shouldBe 201
        plain.body!!["data"].has("sizeClass") shouldBe false
        plain.body!!["data"].has("sizeClassAsOf") shouldBe false

        val sized = create("entities", accountant, base + mapOf("sizeClass" to "small", "sizeClassAsOf" to asOf))
        sized.status shouldBe 201
        get("entities/${sized.id}", accountant).body!!["data"].run {
            this["sizeClass"].asText() shouldBe "small"
            this["sizeClassAsOf"].asText() shouldBe asOf
        }
        val edited = patch("entities/${sized.id}", accountant, sized.ifMatch(), mapOf("sizeClass" to "medium"))
        edited.body!!["data"]["sizeClass"].asText() shouldBe "medium"
        val cleared = patch("entities/${edited.id}", accountant, edited.ifMatch(), mapOf("sizeClass" to null, "sizeClassAsOf" to null))
        cleared.status shouldBe 200
        cleared.body!!["data"].has("sizeClass") shouldBe false

        refused(accountant, base + mapOf("sizeClass" to "huge", "sizeClassAsOf" to asOf)) shouldBe ("sizeClass" to "Pattern")
        refused(accountant, base + mapOf("sizeClass" to "small")) shouldBe ("sizeClassAsOf" to "required")
        val future = LocalDate.now(ZoneOffset.UTC).plusDays(30).toString()
        refused(accountant, base + mapOf("sizeClass" to "small", "sizeClassAsOf" to future)) shouldBe ("sizeClassAsOf" to "in_future")
    }

    /** The first field problem of an entity create that is refused, as (field, code). */
    private fun refused(
        who: Member,
        data: Map<String, Any?>,
    ): Pair<String, String> =
        create("entities", who, data).run {
            status shouldBe 400
            body!!["errors"][0].let { it["field"].asText() to it["code"].asText() }
        }
}
