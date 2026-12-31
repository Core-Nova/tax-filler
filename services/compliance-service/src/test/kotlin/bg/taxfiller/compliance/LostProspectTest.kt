package bg.taxfiller.compliance

import bg.taxfiller.compliance.service.RetentionService
import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

/** V47, L1-23: the retention of a prospect closed as lost, and what a rejection says to other services. Made-up ids only. */
class LostProspectTest : ComplianceTestBase() {
    @Autowired lateinit var retention: RetentionService

    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
    private val zone = ZoneId.of("Europe/Sofia")

    // test-quality: allow-clock the period is counted from the event's day and compared with the real one
    private val closed: Instant = ZonedDateTime.now(zone).minusDays(40).toInstant()
    private val end: String = LocalDate.ofInstant(closed, zone).plusYears(5).toString()

    private fun statusChanged(
        firm: String,
        clientId: String,
        to: String,
        at: Instant,
        from: String = "prospect",
    ) {
        val event = ClientStatusChanged(UUID.randomUUID(), at, UUID.fromString(firm), null, UUID.fromString(clientId), from, to)
        practice.onClientStatusChanged(
            Event(PracticeEvents.CLIENT_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    private fun submitted(
        firm: String,
        clientId: String,
    ): Answer {
        val preparer = accountant(firm)
        val file = newFile(preparer, low, clientId)
        return move("aml-files/${file.id}", preparer, completeChecks(file, preparer).ifMatch(), "submitted")
    }

    private fun decided(
        firm: String,
        file: Answer,
        to: String,
    ): Answer {
        val input = if (to == "rejected") mapOf("comment" to "Example comment") else emptyMap()
        return move("aml-files/${file.id}", accountant(firm), file.ifMatch(), to, input).also { it.status shouldBe 200 }
    }

    private fun keepUntil(
        firm: String,
        file: Answer,
    ): String? =
        get("aml-files/${file.id}", accountant(firm))
            .body!!["data"]
            .get("keepUntil")
            ?.asText()

    private fun clearanceEnded(clientId: String) =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload ->> 'clientId' = ?")
            .params(ComplianceEvents.AML_CLEARANCE_ENDED, clientId)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    @Test
    fun `closing a prospect as lost starts the period of a submitted and an approved file, reopening clears it`() {
        listOf<String?>(null, "approved").forEach { decision ->
            val firm = newFirm()
            val client = someone()
            val file = submitted(firm, client).let { if (decision == null) it else decided(firm, it, decision) }
            keepUntil(firm, file) shouldBe null
            statusChanged(firm, client, "lost", closed)
            keepUntil(firm, file) shouldBe end
            statusChanged(firm, client, "prospect", closed.plusSeconds(60), "lost")
            keepUntil(firm, file) shouldBe null
            statusChanged(firm, client, "lost", closed.plusSeconds(120))
            statusChanged(firm, client, "client", closed.plusSeconds(180), "lost")
            keepUntil(firm, file) shouldBe null
        }
    }

    @Test
    fun `a rejected file keeps the end date of its rejection through closing and reopening`() {
        val firm = newFirm()
        val client = someone()
        val file = decided(firm, submitted(firm, client), "rejected")
        val own = keepUntil(firm, file)
        statusChanged(firm, client, "lost", closed)
        keepUntil(firm, file) shouldBe own
        statusChanged(firm, client, "prospect", closed.plusSeconds(60), "lost")
        keepUntil(firm, file) shouldBe own
    }

    @Test
    fun `a file made for a prospect already lost gets the same end date, and a repeated event changes nothing`() {
        val firm = newFirm()
        val client = someone()
        statusChanged(firm, client, "lost", closed)
        val file = newFile(accountant(firm), low, client)
        keepUntil(firm, file) shouldBe end
        statusChanged(firm, client, "prospect", closed.minusSeconds(60), "lost")
        keepUntil(firm, file) shouldBe end
    }

    @Test
    fun `a status this release does not know leaves the end dates alone`() {
        val firm = newFirm()
        val client = someone()
        val file = submitted(firm, client)
        statusChanged(firm, client, "lost", closed)
        statusChanged(firm, client, "something_new", closed.plusSeconds(60), "lost")
        keepUntil(firm, file) shouldBe end
    }

    @Test
    fun `a rejection, also of a re-review, ends the clearance with ids only, an approval does not`() {
        val firm = newFirm()
        val client = someone()
        val approved = decided(firm, submitted(firm, client), "approved")
        clearanceEnded(client).size shouldBe 0
        val preparer = accountant(firm)
        val again = move("aml-files/${approved.id}", preparer, approved.ifMatch(), "rereview")
        clearanceEnded(client).size shouldBe 0
        val submitted = move("aml-files/${approved.id}", preparer, completeChecks(again, preparer).ifMatch(), "submitted")
        decided(firm, submitted, "rejected")
        clearanceEnded(client)
            .single()
            .fieldNames()
            .asSequence()
            .toList() shouldContainExactlyInAnyOrder
            listOf("eventId", "occurredAt", "firmId", "actorId", "amlFileId", "clientId")
    }

    @Test
    fun `the approved file deleted at the end of its retention ends the clearance too`() {
        val firm = newFirm()
        val client = someone()
        decided(firm, submitted(firm, client), "approved")
        val longAgo = ZonedDateTime.ofInstant(closed, zone).minusYears(6).toInstant()
        statusChanged(firm, client, "lost", longAgo)
        retention.runOnce(100)
        clearanceEnded(client).size shouldBe 1
    }
}
