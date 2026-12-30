package bg.taxfiller.compliance

import bg.taxfiller.compliance.service.RetentionService
import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

/** L1-11: a partner keeps a file longer (never shorter) and places or lifts a hold that the retention sweep respects. */
class AmlRetentionTest : ComplianceTestBase() {
    @Autowired lateinit var retention: RetentionService

    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
    private val zone = ZoneId.of("Europe/Sofia")
    private val today: LocalDate get() = LocalDate.now(zone)

    private fun statusChanged(
        firm: String,
        clientId: String,
        from: String,
        to: String,
        at: Instant,
    ) {
        val event = ClientStatusChanged(UUID.randomUUID(), at, UUID.fromString(firm), null, UUID.fromString(clientId), from, to)
        practice.onClientStatusChanged(
            Event(PracticeEvents.CLIENT_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    private fun sweep() {
        while (retention.runOnce(BATCH) == BATCH) {
            // other tests' files may be past their retention as well
        }
    }

    // test-quality: allow-clock the sweep and the limits are judged by the real day
    private fun yearsAgo(years: Long): Instant = ZonedDateTime.now(zone).minusYears(years).toInstant()

    private fun errorOf(answer: Answer): String {
        answer.status shouldBe 400
        val error = answer.body!!["errors"].single()
        return "${error["field"].asText()} ${error["code"].asText()}"
    }

    private fun longer(date: LocalDate) = mapOf("reason" to "longer_term", "keepUntil" to date.toString())

    private fun fromYear(date: String) = mapOf("reason" to "calendar_year", "countFrom" to date)

    @Test
    fun `a partner lengthens the period of a former client's approved file, by at most two years, never shortens it`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val partner = partner(firm)
        val client = someone()
        val file = newFile(preparer, low, client)
        val path = "aml-files/${file.id}"
        val submitted = move(path, preparer, completeChecks(file, preparer).ifMatch(), "submitted")
        move(path, partner, submitted.ifMatch(), "approved").status shouldBe 200
        statusChanged(firm, client, "client", "former", yearsAgo(1))
        val before = get(path, partner)
        val end = LocalDate.parse(before.body!!["data"]["keepUntil"].asText())
        end shouldBe today.minusYears(1).plusYears(5)

        put("$path/retention", preparer, before.ifMatch(), longer(end.plusYears(1))).code shouldBe "partner_only"
        put("$path/retention", partner, null, longer(end.plusYears(1))).status shouldBe 428
        errorOf(put("$path/retention", partner, before.ifMatch(), longer(end.minusDays(1)))) shouldBe "keepUntil not_later"
        errorOf(put("$path/retention", partner, before.ifMatch(), longer(end.plusYears(2).plusDays(1)))) shouldBe "keepUntil too_late"
        errorOf(put("$path/retention", partner, before.ifMatch(), mapOf("reason" to "longer_term"))) shouldBe "keepUntil required"
        errorOf(put("$path/retention", partner, before.ifMatch(), mapOf("reason" to "because"))) shouldBe "reason Pattern"

        val kept = put("$path/retention", partner, before.ifMatch(), longer(end.plusYears(2)))
        kept.status shouldBe 200
        kept.body!!["data"]["keepUntil"].asText() shouldBe end.plusYears(2).toString()
        kept.body!!["data"]["retention"]["baseUntil"].asText() shouldBe end.toString()
        kept.body!!["status"]["key"].asText() shouldBe "approved"
        val line = get("$path/history", preparer).body!!["items"][0]
        line["changes"].map { it.asText() } shouldContainExactly listOf("keepUntil", "retention")
        line["actorId"].asText() shouldBe partner.sub
        errorOf(put("$path/retention", partner, kept.ifMatch(), longer(end.plusYears(1)))) shouldBe "keepUntil not_later"
        put("$path/retention", partner(newFirm()), kept.ifMatch(), longer(end.plusYears(2))).status shouldBe 404
    }

    @Test
    fun `counting from a calendar year is kept while the client is active and used when the relationship ends`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val file = newFile(partner, low, client)
        val path = "aml-files/${file.id}"
        errorOf(put("$path/retention", partner, file.ifMatch(), longer(today.plusYears(6)))) shouldBe "keepUntil no_end_date"
        val nextYear = today.year + 1
        val counted = put("$path/retention", partner, file.ifMatch(), fromYear("$nextYear-01-01"))
        counted.status shouldBe 200
        counted.body!!["data"].has("keepUntil") shouldBe false
        counted.body!!["data"]["retention"]["countFrom"].asText() shouldBe "$nextYear-01-01"
        statusChanged(firm, client, "client", "former", yearsAgo(1))
        get(path, partner).body!!["data"]["keepUntil"].asText() shouldBe "${nextYear + 5}-01-01"
    }

    @Test
    fun `an extended file outlives its first end date in the sweep`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val file = newFile(partner, low, client)
        statusChanged(firm, client, "client", "former", yearsAgo(6))
        val path = "aml-files/${file.id}"
        val current = get(path, partner)
        val end = LocalDate.parse(current.body!!["data"]["keepUntil"].asText())
        put("$path/retention", partner, current.ifMatch(), longer(end.plusYears(2))).status shouldBe 200
        sweep()
        get(path, partner).status shouldBe 200
    }

    @Test
    fun `a hold stops the sweep until a partner lifts it`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val partner = partner(firm)
        val client = someone()
        val file = newFile(accountant, low, client)
        val path = "aml-files/${file.id}"
        statusChanged(firm, client, "client", "former", yearsAgo(6))
        val current = get(path, partner)
        put("$path/hold", accountant, current.ifMatch(), mapOf("reason" to "firm_decision")).code shouldBe "partner_only"
        put("$path/hold", partner, current.ifMatch(), mapOf("reason" to "Something")).status shouldBe 400
        val held = put("$path/hold", partner, current.ifMatch(), mapOf("reason" to "firm_decision"))
        held.status shouldBe 200
        held.body!!["data"]["hold"]["reason"].asText() shouldBe "firm_decision"
        held.body!!["data"]["hold"]["placedBy"].asText() shouldBe partner.sub
        put("$path/hold", partner, held.ifMatch(), mapOf("reason" to "firm_decision")).version shouldBe held.version
        // no edit, not even an ordinary one, takes the hold or the dates away
        val edited = patch(path, accountant, held.ifMatch(), mapOf("hold" to null, "retention" to null, "note" to "x"))
        edited.body!!["data"]["hold"]["reason"].asText() shouldBe "firm_decision"

        sweep()
        val stays = get(path, partner)
        stays.status shouldBe 200
        stays.body!!["actions"].map { it["key"].asText() } shouldNotContain "delete"
        delete(path, accountant, stays.ifMatch()).body!!["reason"].asText() shouldBe "on_hold"

        delete("$path/hold", accountant, stays.ifMatch()).code shouldBe "partner_only"
        val lifted = delete("$path/hold", partner, stays.ifMatch())
        lifted.status shouldBe 200
        lifted.body!!["data"].has("hold") shouldBe false
        sweep()
        get(path, partner).status shouldBe 404
    }

    @Test
    fun `a hold survives the client coming back and leaving again, and is not visible to the sweep's policy`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val file = newFile(partner, low, client)
        val path = "aml-files/${file.id}"
        statusChanged(firm, client, "client", "former", yearsAgo(9))
        put("$path/hold", partner, get(path, partner).ifMatch(), mapOf("reason" to "legal_claim")).status shouldBe 200
        statusChanged(firm, client, "former", "client", yearsAgo(8))
        val active = get(path, partner)
        active.body!!["data"].has("keepUntil") shouldBe false
        active.body!!["data"]["hold"]["reason"].asText() shouldBe "legal_claim"
        statusChanged(firm, client, "client", "former", yearsAgo(6))
        sweep()
        val again = get(path, partner)
        again.status shouldBe 200
        again.body!!["data"]["hold"]["reason"].asText() shouldBe "legal_claim"
        LocalDate.parse(again.body!!["data"]["keepUntil"].asText()).isBefore(today) shouldBe true
        val seen =
            inFirm(null) {
                jdbc
                    .sql("select set_config('app.retention_sweep', 'on', true)")
                    .query(String::class.java)
                    .single()
                jdbc
                    .sql("select count(*) from aml_file where id = cast(? as uuid)")
                    .param(file.id)
                    .query(Int::class.java)
                    .single()
            }
        seen shouldBe 0
    }

    @Test
    fun `keeping longer and holding send no event and no notice`() {
        val firm = newFirm()
        val partner = partner(firm)
        val file = newFile(partner, low)
        val path = "aml-files/${file.id}"
        val held = put("$path/hold", partner, file.ifMatch(), mapOf("reason" to "firm_decision"))
        put("$path/retention", partner, held.ifMatch(), fromYear("${today.year + 1}-01-01")).status shouldBe 200
        val subjects =
            jdbc
                .sql("select distinct subject from outbox_event where payload::text like ?")
                .param("%${file.id}%")
                .query(String::class.java)
                .list()
        subjects.filterNot { it.startsWith("audit.") } shouldBe emptyList()
    }

    private companion object {
        const val BATCH = 50
    }
}
