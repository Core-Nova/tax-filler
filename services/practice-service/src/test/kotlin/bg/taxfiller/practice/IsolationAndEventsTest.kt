package bg.taxfiller.practice

import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.practice.config.TemplateTransactionRunner
import bg.taxfiller.practice.event.MemberEventsListener
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Clock
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** Row-level security, identity's member events and the outbox relay. */
class IsolationAndEventsTest : PracticeTestBase() {
    @Autowired lateinit var members: MemberEventsListener

    @Autowired lateinit var outbox: OutboxStore

    private fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }

    @Test
    fun `row-level security shows a query only the rows of the firm it bound, and none without a firm`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        create("entities", partner, mapOf("clientId" to client.id, "name" to "Example Ltd", "entityKind" to "company"))
        create("assignments", partner, mapOf("clientId" to client.id, "leadId" to partner.sub, "restricted" to true))
        val tables = listOf("client_group", "entity", "assignment", "record_activity", "idempotency_key", "client_access")
        tables.forEach { table ->
            (count(table, firm) > 0) shouldBe true
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
        val foreignInsert =
            runCatching {
                inFirm(newFirm()) {
                    jdbc
                        .sql("update client_group set data = data where id = ?")
                        .param(UUID.fromString(client.id))
                        .update()
                }
            }
        foreignInsert.getOrNull() shouldBe 0
    }

    @Test
    fun `row-level security covers the registers, intake forms and portal access`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val entity = create("entities", partner, mapOf("clientId" to client.id, "name" to "Example Ltd", "entityKind" to "company"))
        val contact =
            create(
                "contacts",
                partner,
                mapOf(
                    "clientId" to client.id,
                    "name" to "Example Person",
                    "email" to "person@example.test",
                    "roles" to listOf(mapOf("role" to "owner")),
                ),
            )
        create("poas", partner, mapOf("clientId" to client.id, "entityId" to entity.id, "scope" to "vat")).status shouldBe 201
        create("keps", partner, mapOf("holderId" to partner.sub, "expiresOn" to "2027-01-31")).status shouldBe 201
        create("intake-forms", partner, mapOf("clientId" to client.id)).status shouldBe 201
        val access = create("portal-access", partner, mapOf("clientId" to client.id, "contactId" to contact.id, "rights" to listOf("sign")))
        joinPortal(access, partner, someone()).body!!["status"]["key"].asText() shouldBe "active"
        listOf("poa", "kep", "intake_form", "client_portal_access", "portal_access").forEach { table ->
            (count(table, firm) > 0) shouldBe true
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
    }

    @Test
    fun `a member deactivated in identity is refused at once, and let in again when they rejoin`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val client = newClient(partner)
        get("clients/${client.id}", accountant).status shouldBe 200
        val user = UUID.fromString(accountant.sub)
        val firmId = UUID.fromString(firm)
        val off = MemberDeactivated(UUID.randomUUID(), FIXED_INSTANT, firmId, UUID.fromString(partner.sub), UUID.randomUUID(), user, null)
        members.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), off.eventId.toString(), 1))
        get("clients/${client.id}", accountant).run {
            status shouldBe 403
            code shouldBe "member_inactive"
        }
        get("clients", accountant).code shouldBe "member_inactive"
        members.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), off.eventId.toString(), 2))
        val on =
            MemberJoined(
                UUID.randomUUID(),
                FIXED_INSTANT,
                firmId,
                UUID.fromString(partner.sub),
                UUID.randomUUID(),
                user,
                listOf("accountant"),
            )
        members.onJoined(Event(FirmEvents.MEMBER_JOINED, json.writeValueAsBytes(on), on.eventId.toString(), 1))
        get("clients/${client.id}", accountant).status shouldBe 200
    }

    @Test
    fun `the relay publishes practice events and decision records with their ids, a name only in the search feed`() {
        val partner = partner(newFirm())
        val client = newClient(partner, "Example Secret Name")
        create("assignments", partner, mapOf("clientId" to client.id, "leadId" to partner.sub))
        val sent = CopyOnWriteArrayList<Triple<String, String, String>>()
        val publisher =
            object : CommandPublisher {
                override fun publish(
                    subject: String,
                    messageId: String,
                    data: ByteArray,
                ) {
                    sent += Triple(subject, messageId, String(data))
                }
            }
        // test-quality: allow-clock rows are due by the database time
        val relay = OutboxRelay(outbox, publisher, TemplateTransactionRunner(tx), Clock.systemUTC())
        while (relay.runOnce() > 0) {
            // drain every pending row, other tests' included
        }
        val access = sent.filter { it.first == PracticeEvents.CLIENT_ACCESS_CHANGED && it.third.contains(client.id) }
        access.size shouldBe 1
        json.readTree(access[0].third)["eventId"].asText() shouldBe access[0].second
        sent.map { it.first } shouldContain AuditEvents.DECISION
        // the search feed (AX12) is the one channel that carries a name, as the label
        sent.filterNot { it.first.startsWith("search.") }.forEach { it.third shouldNotContain "Example Secret Name" }
    }
}
