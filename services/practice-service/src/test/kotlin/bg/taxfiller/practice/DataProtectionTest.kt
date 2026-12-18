package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

/** Shared steps: a client with two portal accesses (one joined, one invited), offboarded to former. */
abstract class FormerClientSetup : PracticeTestBase() {
    protected data class Offboarded(
        val partner: Member,
        val clientId: String,
        val accessIds: List<String>,
    )

    protected fun offboardWithPortal(): Offboarded {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        makeActiveClient(firm, client.id)
        val joined = create("portal-access", partner, access(client.id, contactOf(partner, client.id).id))
        joinPortal(joined, partner, someone()).body!!["status"]["key"].asText() shouldBe "active"
        val second =
            create(
                "contacts",
                partner,
                mapOf(
                    "clientId" to client.id,
                    "name" to "Second Contact",
                    "email" to "two@example.test",
                    "roles" to listOf(mapOf("role" to "approver")),
                ),
            )
        second.status shouldBe 201
        val invited = create("portal-access", partner, access(client.id, second.id))
        invited.status shouldBe 201
        val active = get("clients/${client.id}", partner)
        val leaving = move("clients/${client.id}", partner, active.ifMatch(), "leaving", mapOf("handoverDate" to "2026-12-31"))
        leaving.status shouldBe 200
        move("clients/${client.id}", partner, leaving.ifMatch(), "former").status shouldBe 200
        return Offboarded(partner, client.id, listOf(joined.id, invited.id))
    }

    protected fun statusesOf(done: Offboarded): List<String> =
        done.accessIds.map { get("portal-access/$it", done.partner).body!!["status"]["key"].asText() }

    private fun access(
        clientId: String,
        contactId: String,
    ) = mapOf("clientId" to clientId, "contactId" to contactId, "rights" to listOf("upload"))
}

/** AF28 (flag `firm.data_protection`, on in the shared test context): a former client loses its portal at once. */
class DataProtectionTest : FormerClientSetup() {
    @Test
    fun `a client that becomes former loses every portal access in the same move, announced and in the history`() {
        val done = offboardWithPortal()
        statusesOf(done) shouldContainExactlyInAnyOrder listOf("removed", "removed")
        val announced =
            outboxEvents(PracticeEvents.PORTAL_ACCESS_CHANGED, done.clientId).filter { it["status"].asText() == "removed" }
        announced.map { it["portalAccessId"].asText() } shouldContainExactlyInAnyOrder done.accessIds
        announced.all { !it["active"].asBoolean(true) } shouldBe true
        val lines = get("portal-access/${done.accessIds[0]}/history", done.partner).body!!["items"]
        lines[0]["to"].asText() shouldBe "removed"
        lines[0]["actorId"].asText() shouldBe done.partner.sub
    }
}

/** `firm.data_protection` off: a handover leaves portal access as it was (the behaviour before AF28). */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.practice.flags.enabled=firm.practice", ESIGN_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class DataProtectionFlagOffTest : FormerClientSetup() {
    @Test
    fun `with the flag off a former client keeps its portal access`() {
        statusesOf(offboardWithPortal()) shouldContainExactlyInAnyOrder listOf("active", "invited")
    }
}
