package bg.taxfiller.compliance

import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

/** L1-23: the file of someone who never became a client has an end date from its rejection, until they become one. */
class RejectedProspectTest : ComplianceTestBase() {
    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
    private val zone = ZoneId.of("Europe/Sofia")

    // test-quality: allow-clock the period runs from the real day of the rejection
    private val today: LocalDate get() = LocalDate.now(zone)

    private fun statusChanged(
        firm: String,
        clientId: String,
        from: String,
        to: String,
        // test-quality: allow-clock the end date is counted from the event's day and compared with the real one
        at: Instant = Instant.now(),
    ) {
        val event = ClientStatusChanged(UUID.randomUUID(), at, UUID.fromString(firm), null, UUID.fromString(clientId), from, to)
        practice.onClientStatusChanged(
            Event(PracticeEvents.CLIENT_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    private fun rejected(
        firm: String,
        clientId: String,
    ): Answer {
        val preparer = accountant(firm)
        val file = newFile(preparer, low, clientId)
        val path = "aml-files/${file.id}"
        val submitted = move(path, preparer, completeChecks(file, preparer).ifMatch(), "submitted")
        return move(path, accountant(firm), submitted.ifMatch(), "rejected", mapOf("comment" to "Непълни данни"))
            .also { it.status shouldBe 200 }
    }

    private fun keepUntil(
        firm: String,
        file: Answer,
    ): String? =
        get("aml-files/${file.id}", accountant(firm))
            .body!!["data"]
            .get("keepUntil")
            ?.asText()

    @Test
    fun `a rejected prospect's file is kept five years from the rejection`() {
        val firm = newFirm()
        keepUntil(firm, rejected(firm, someone())) shouldBe today.plusYears(5).toString()
    }

    @Test
    fun `becoming a client clears it, and the end of the relationship starts the period again`() {
        val firm = newFirm()
        val client = someone()
        val file = rejected(firm, client)
        statusChanged(firm, client, "prospect", "client")
        keepUntil(firm, file) shouldBe null
        val left = ZonedDateTime.now(zone).plusDays(40).toInstant()
        statusChanged(firm, client, "leaving", "former", left)
        keepUntil(firm, file) shouldBe LocalDate.ofInstant(left, zone).plusYears(5).toString()
    }

    @Test
    fun `a file rejected during a relationship gets no end date`() {
        val firm = newFirm()
        val client = someone()
        statusChanged(firm, client, "prospect", "client")
        val file = rejected(firm, client)
        keepUntil(firm, file) shouldBe null
        statusChanged(firm, client, "client", "leaving")
        keepUntil(firm, file) shouldBe null
        keepUntil(firm, rejected(firm, client)) shouldBe null
    }

    @Test
    fun `a former client's rejected file keeps the end date of the relationship`() {
        val firm = newFirm()
        val client = someone()
        val ended = ZonedDateTime.now(zone).minusYears(1).toInstant()
        statusChanged(firm, client, "leaving", "former", ended)
        keepUntil(firm, rejected(firm, client)) shouldBe LocalDate.ofInstant(ended, zone).plusYears(5).toString()
    }

    @Test
    fun `a partner may hold it or keep it longer`() {
        val firm = newFirm()
        val partner = partner(firm)
        val file = rejected(firm, someone())
        val path = "aml-files/${file.id}"
        val end = today.plusYears(5)
        val longer = mapOf("reason" to "longer_term", "keepUntil" to end.plusYears(1).toString())
        val kept = put("$path/retention", partner, file.ifMatch(), longer)
        kept.status shouldBe 200
        keepUntil(firm, file) shouldBe end.plusYears(1).toString()
        put("$path/hold", partner, kept.ifMatch(), mapOf("reason" to "legal_claim")).status shouldBe 200
    }
}
