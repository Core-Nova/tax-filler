package bg.taxfiller.conversation

import bg.taxfiller.conversation.config.TemplateTransactionRunner
import bg.taxfiller.conversation.event.MemberEventsListener
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.PortalAccessChanged
import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Clock
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** Row-level security, identity's and practice's events and the outbox relay. */
class IsolationAndEventsTest : ConversationTestBase() {
    @Autowired lateinit var members: MemberEventsListener

    @Autowired lateinit var outbox: OutboxStore

    private fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }

    private fun event(
        subject: String,
        payload: Any,
        id: UUID,
    ) = Event(subject, json.writeValueAsBytes(payload), id.toString(), 1)

    @Test
    fun `row-level security shows a query only the rows of the firm it bound, and none without a firm`() {
        val firm = newFirm()
        val partner = partner(firm)
        newItem(partner)
        restrict(firm, someone(), partner.sub)
        val tables =
            listOf(
                "mailbox",
                "mailbox_token",
                "triage_item",
                "thread",
                "message",
                "sealed_content",
                "inbound_message",
                "record_activity",
                "idempotency_key",
                "client_access",
            )
        tables.forEach { table ->
            (count(table, firm) > 0) shouldBe true
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
        val foreignUpdate = inFirm(newFirm()) { jdbc.sql("update triage_item set data = data").update() }
        foreignUpdate shouldBe 0
    }

    @Test
    fun `a member deactivated in identity is refused at once, and let in again when they rejoin`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val item = newItem(partner)
        val user = UUID.fromString(accountant.sub)
        val firmId = UUID.fromString(firm)
        val off = MemberDeactivated(UUID.randomUUID(), TEST_NOW, firmId, UUID.fromString(partner.sub), UUID.randomUUID(), user, null)
        members.onDeactivated(event(FirmEvents.MEMBER_DEACTIVATED, off, off.eventId))
        get("triage-items/${item.id}", accountant).code shouldBe "member_inactive"
        get("mailboxes", accountant).code shouldBe "member_inactive"
        val on =
            MemberJoined(
                UUID.randomUUID(),
                TEST_NOW,
                firmId,
                UUID.fromString(partner.sub),
                UUID.randomUUID(),
                user,
                listOf("accountant"),
            )
        members.onJoined(event(FirmEvents.MEMBER_JOINED, on, on.eventId))
        get("triage-items/${item.id}", accountant).status shouldBe 200
    }

    @Test
    fun `practice's portal access events reach the projection`() {
        val firm = newFirm()
        val access =
            PortalAccessChanged(
                UUID.randomUUID(),
                TEST_NOW,
                UUID.fromString(firm),
                null,
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                someone(),
                true,
                listOf("approve"),
                emptyList(),
            )
        practice.onPortalAccessChanged(event(PracticeEvents.PORTAL_ACCESS_CHANGED, access, access.eventId))
        count("portal_access", firm) shouldBe 1
        count("portal_access", newFirm()) shouldBe 0
        val removed = access.copy(eventId = UUID.randomUUID(), active = false)
        practice.onPortalAccessChanged(event(PracticeEvents.PORTAL_ACCESS_CHANGED, removed, removed.eventId))
        count("portal_access", firm) shouldBe 0
    }

    @Test
    fun `the relay publishes conversation events and decision records with their ids, never a subject or an address`() {
        val partner = partner(newFirm())
        val (_, token) = newMailbox(partner)
        inbound(token, mail(extra = mapOf("subject" to "Example Secret Subject"))).status shouldBe 202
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
        // test-quality: allow-clock the relay compares next_attempt_at, which the database sets with its own now()
        val relay = OutboxRelay(outbox, publisher, TemplateTransactionRunner(tx), Clock.systemUTC())
        while (relay.runOnce() > 0) {
            // drain every pending row, other tests' included
        }
        val created = sent.filter { it.first == ConversationEvents.TRIAGE_ITEM_CREATED && it.third.contains(partner.firm) }
        created.size shouldBe 1
        json.readTree(created[0].third)["eventId"].asText() shouldBe created[0].second
        sent.map { it.first } shouldContain ConversationEvents.MESSAGE_RECEIVED
        sent.map { it.first } shouldContain AuditEvents.DECISION
        sent.forEach {
            it.third shouldNotContain "Example Secret Subject"
            it.third shouldNotContain "anna@example.test"
        }
    }
}
