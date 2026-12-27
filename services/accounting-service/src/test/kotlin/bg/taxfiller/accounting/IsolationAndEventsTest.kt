package bg.taxfiller.accounting

import bg.taxfiller.accounting.config.TemplateTransactionRunner
import bg.taxfiller.messaging.AccountingEvents
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.OutboxRelay
import bg.taxfiller.messaging.OutboxStore
import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Clock
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** Row-level security, restricted clients, identity's and practice's events, erasure and the outbox relay. */
class IsolationAndEventsTest : AccountingTestBase() {
    @Autowired lateinit var outbox: OutboxStore

    private fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }

    /** A closed month of a new firm with one entry; the partner needs no second person. */
    private fun closedMonth(who: Member): Answer {
        put("accounting-settings", who, mapOf("version" to 0, "requireApproval" to false)).status shouldBe 200
        val period = newPeriod(who)
        readyEntry(who, period.id)
        period(period.id, who, "checked").status shouldBe 200
        return period(period.id, who, "closed").also { it.status shouldBe 200 }
    }

    @Test
    fun `row-level security shows a query only the rows of the firm it bound, and none without a firm`() {
        val who = partner(newFirm())
        closedMonth(who)
        joined(who)
        val tables =
            listOf("accounting_profile", "accounting_setting", "vat_period", "vat_entry", "vat_snapshot", "vat_snapshot_file") +
                listOf("record_activity", "idempotency_key", "member_status")
        tables.forEach { table ->
            (count(table, who.firm) > 0) shouldBe true
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
        inFirm(newFirm()) { jdbc.sql("update vat_entry set subject = 'x'").update() } shouldBe 0
    }

    @Test
    fun `another firm's records do not exist`() {
        val period = closedMonth(partner(newFirm()))
        val stranger = partner(newFirm())
        val entry = "vat/entries?period=${period.id}"
        listOf("", "/view", "/history", "/snapshots", "/snapshots/1/files/DEKLAR.TXT").forEach {
            get("vat/periods/${period.id}$it", stranger).status shouldBe 404
        }
        get(entry, stranger).body!!["items"].size() shouldBe 0
        create("vat/entries", stranger, sale("1") + ("periodId" to period.id)).status shouldBe 404
    }

    @Test
    fun `a restricted client's books are hidden from people not assigned to it, in lists too`() {
        val firm = newFirm()
        val assigned = accountant(firm)
        val client = someone()
        val entity = entity(client)
        val profile = newProfile(assigned, entity)
        val period = newPeriod(assigned, entityId = entity)
        val entry = newEntry(assigned, period.id)
        restrict(firm, client, assigned.sub)
        val other = accountant(firm)
        listOf("accounting-profiles/${profile.id}", "vat/periods/${period.id}", "vat/entries/${entry.id}").forEach {
            get(it, other).status shouldBe 404
            get(it, assigned).status shouldBe 200
            get(it, partner(firm)).status shouldBe 200
        }
        listOf("accounting-profiles", "vat/periods", "vat/entries").forEach {
            get(it, other).body!!["items"].size() shouldBe 0
            get(it, assigned).body!!["items"].size() shouldBe 1
        }
        create("vat/periods", other, mapOf("entityId" to entity, "period" to "2026-05")).status shouldBe 404
        create("vat/entries", other, sale("1") + ("periodId" to period.id)).status shouldBe 404
    }

    @Test
    fun `a member deactivated in identity is refused at once, and a portal contact never sees the books`() {
        val firm = newFirm()
        val client = someone()
        val who = accountant(firm)
        val profile = newProfile(who, entity(client))
        get("accounting-profiles/${profile.id}", contact(firm, client)).status shouldBe 403
        val off =
            MemberDeactivated(
                UUID.randomUUID(),
                FIXED_INSTANT,
                UUID.fromString(firm),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.fromString(who.sub),
                null,
            )
        memberEvents.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), off.eventId.toString(), 1))
        get("accounting-profiles/${profile.id}", who).code shouldBe "member_inactive"
    }

    private fun clientStatus(
        firm: String,
        client: String,
        to: String,
        at: String,
    ) {
        val event =
            ClientStatusChanged(UUID.randomUUID(), Instant.parse(at), UUID.fromString(firm), null, UUID.fromString(client), "client", to)
        practice.onClientStatusChanged(
            Event(PracticeEvents.CLIENT_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    @Test
    fun `an erasure shows first, waits for the retention and then leaves nothing of the entity`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val entity = entity(client)
        val profile = newProfile(partner, entity, mapOf("vatRegistrations" to OLD_REGISTRATION))
        val period = newPeriod(partner, "2012-03", entity)
        newEntry(partner, period.id, mapOf("documentDate" to "2012-03-05"))
        val path = "accounting-profiles/${profile.id}/erasure"
        post(path, accountant(firm), emptyMap<String, Any>()).status shouldBe 403
        val dry = post(path, partner, emptyMap<String, Any>()).body!!
        dry["dryRun"].asBoolean() shouldBe true
        dry["entries"].asInt() shouldBe 1
        dry["keepUntil"].isNull shouldBe true
        post(path, partner, mapOf("dryRun" to false)).code shouldBe "retention_running"
        clientStatus(firm, client, "former", "2026-01-10T10:00:00Z")
        val running = post(path, partner, mapOf("dryRun" to false))
        running.status shouldBe 409
        running.body!!["keepUntil"].asText() shouldBe "2036-12-31"
        inFirm(firm) { jdbc.sql("update client_status set since = '2013-01-10T10:00:00Z'").update() }
        post(path, partner, mapOf("dryRun" to false)).body!!["periods"].asInt() shouldBe 1
        get("accounting-profiles/${profile.id}", partner).status shouldBe 404
        listOf("accounting_profile", "vat_period", "vat_entry").forEach { count(it, firm) shouldBe 0 }
        count("record_activity", firm) shouldBe 1
        outboxWhere(AccountingEvents.PROFILE_CHANGED, "profileId", profile.id).last()["change"].asText() shouldBe "erased"
    }

    @Test
    fun `the relay publishes events and decision records with their ids, never a partner, a number or an amount`() {
        val who = partner(newFirm())
        val period = closedMonth(who)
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
        val moves = sent.filter { it.first == AccountingEvents.VAT_PERIOD_STATUS_CHANGED && it.third.contains(period.id) }
        moves.map { json.readTree(it.third)["to"].asText() } shouldBe listOf("checked", "closed")
        json.readTree(moves[0].third)["eventId"].asText() shouldBe moves[0].second
        sent.map { it.first } shouldContain AuditEvents.DECISION
        sent.forEach {
            it.third shouldNotContain "BG000000000"
            it.third shouldNotContain "Примерен"
            it.third shouldNotContain "100.00"
        }
    }

    private companion object {
        val OLD_REGISTRATION = listOf(mapOf("vatNumber" to "BG000000000", "ground" to "art96", "from" to "2010-01-01"))
    }
}
