package bg.taxfiller.compliance

import bg.taxfiller.compliance.config.TemplateTransactionRunner
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Clock
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** Row-level security, identity's and practice's events, portal contacts and the outbox relay. */
class IsolationAndEventsTest : ComplianceTestBase() {
    @Autowired lateinit var outbox: OutboxStore

    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")

    private fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }

    @Test
    fun `row-level security shows a query only the rows of the firm it bound, and none without a firm`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val file = newFile(accountant, low)
        addPart(
            "aml-files/${file.id}/owners",
            accountant,
            file.ifMatch(),
            mapOf("name" to "Примерно Име", "sharePercent" to "100"),
        ).status shouldBe 201
        restrict(firm, someone(), accountant.sub)
        contact(firm, someone())
        listOf("aml_file", "sealed_content", "record_activity", "idempotency_key", "client_access", "portal_access").forEach { table ->
            (count(table, firm) > 0) shouldBe true
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
        inFirm(newFirm()) { jdbc.sql("update aml_file set data = data").update() } shouldBe 0
    }

    @Test
    fun `a member deactivated in identity is refused at once, and let in again when they rejoin`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val file = newFile(partner(firm), low)
        val off =
            MemberDeactivated(
                UUID.randomUUID(),
                FIXED_INSTANT,
                UUID.fromString(firm),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.fromString(accountant.sub),
                null,
            )
        memberEvents.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), off.eventId.toString(), 1))
        get("aml-files/${file.id}", accountant).code shouldBe "member_inactive"
        get("aml-files", accountant).code shouldBe "member_inactive"
        joined(accountant)
        get("aml-files/${file.id}", accountant).status shouldBe 200
    }

    @Test
    fun `a client's portal contact never sees the AML file`() {
        val firm = newFirm()
        val client = someone()
        val file = newFile(accountant(firm), low, client)
        val portal = contact(firm, client)
        get("aml-files/${file.id}", portal).status shouldBe 403
        get("aml-files", portal).status shouldBe 404
    }

    @Test
    fun `the relay publishes compliance events and decision records with their ids, never an answer or an owner`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val file = newFile(preparer, low)
        val owned =
            addPart(
                "aml-files/${file.id}/owners",
                preparer,
                file.ifMatch(),
                mapOf("name" to "Скрито Име", "identifier" to "0000000000", "sharePercent" to "100"),
            )
        val submitted = move("aml-files/${file.id}", preparer, completeChecks(owned, preparer).ifMatch(), "submitted")
        move("aml-files/${file.id}", accountant(firm), submitted.ifMatch(), "approved").status shouldBe 200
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
        val approved = sent.filter { it.first == ComplianceEvents.AML_APPROVED && it.third.contains(file.id) }
        approved.size shouldBe 1
        json.readTree(approved[0].third)["eventId"].asText() shouldBe approved[0].second
        sent.map { it.first } shouldContain ComplianceEvents.AML_SUBMITTED
        sent.map { it.first } shouldContain AuditEvents.DECISION
        sent.forEach {
            it.third shouldNotContain "Скрито"
            it.third shouldNotContain "0000000000"
        }
    }
}
