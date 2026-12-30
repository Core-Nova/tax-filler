package bg.taxfiller.compliance

import bg.taxfiller.compliance.service.RetentionService
import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.util.UUID

/** L1-12: an earlier review round stays readable and sealed, and what a submitted file held is superseded, not removed. */
class AmlRoundsTest : ComplianceTestBase() {
    @Autowired lateinit var retention: RetentionService

    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
    private val owner = mapOf("name" to "Примерен Собственик", "identifier" to "0000000000", "sharePercent" to "100")

    /** A file with one owner and one document, approved by [reviewer] and opened for a new review. */
    private fun reopened(
        preparer: Member,
        reviewer: Member,
        clientId: String = someone(),
    ): Answer {
        val file = newFile(preparer, low, clientId)
        val path = "aml-files/${file.id}"
        val owned = addPart("$path/owners", preparer, file.ifMatch(), owner)
        val documented = addPart("$path/documents", preparer, owned.ifMatch(), mapOf("documentId" to someone(), "kind" to "id_card"))
        val submitted = move(path, preparer, completeChecks(documented, preparer).ifMatch(), "submitted")
        submitted.body!!["data"]["submittedAt"].isTextual shouldBe true
        val approved = move(path, reviewer, submitted.ifMatch(), "approved")
        approved.body!!["data"]["approvedAt"].isTextual shouldBe true
        return move(path, reviewer, approved.ifMatch(), "rereview").also { it.status shouldBe 200 }
    }

    @Test
    fun `the round before a re-review stays readable as it was approved`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val open = reopened(preparer, reviewer)
        val path = "aml-files/${open.id}"
        open.body!!["data"].has("approvedAt") shouldBe false
        open.body!!["data"].has("submittedAt") shouldBe false
        val changed = put("$path/answers", preparer, open.ifMatch(), low + ("country" to "NL"))
        val ownerId = changed.body!!["data"]["owners"][0]["id"].asText()
        patch("$path/owners/$ownerId", preparer, changed.ifMatch(), mapOf("sharePercent" to "10")).status shouldBe 200

        val round = get("$path/rounds", preparer).body!!["items"].single()
        round["round"].asInt() shouldBe 1
        round["closedBy"].asText() shouldBe reviewer.sub
        val data = round["data"]
        data["answers"]["country"].asText() shouldBe "BG"
        data["rating"].asText() shouldBe "low"
        data["checks"].all { it["done"].asBoolean() && it["doneBy"].asText() == preparer.sub } shouldBe true
        data["owners"][0]["sharePercent"].asText() shouldBe "100"
        data["documents"].size() shouldBe 1
        data["preparedBy"].asText() shouldBe preparer.sub
        data["approvedBy"].asText() shouldBe reviewer.sub
        data["approvedAt"].isTextual shouldBe true
        data.has("ownerIndex") shouldBe false

        get("$path/rounds", member(firm, "reception")).code shouldBe "permission_missing"
        get("$path/rounds", accountant(newFirm())).status shouldBe 404
        get("aml-files/${newFile(preparer, low).id}/rounds", preparer).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `every round is kept, newest first`() {
        val firm = newFirm()
        val one = accountant(firm)
        val two = accountant(firm)
        val open = reopened(one, two)
        val path = "aml-files/${open.id}"
        val sent = move(path, two, completeChecks(open, two).ifMatch(), "submitted")
        move(path, two, move(path, one, sent.ifMatch(), "approved").ifMatch(), "rereview").status shouldBe 200
        val rounds = get("$path/rounds", one).body!!["items"]
        rounds.map { it["round"].asInt() } shouldContainExactly listOf(2, 1)
        rounds.map { it["data"]["approvedBy"].asText() } shouldContainExactly listOf(one.sub, two.sub)
    }

    @Test
    fun `an owner and a document of a file that was submitted are superseded, and may be added again`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val open = reopened(preparer, accountant(firm))
        val path = "aml-files/${open.id}"
        val ownerId = open.body!!["data"]["owners"][0]["id"].asText()
        val documentId = open.body!!["data"]["documents"][0]["documentId"].asText()
        val less = delete("$path/owners/$ownerId", preparer, open.ifMatch())
        less.status shouldBe 200
        val kept = less.body!!["data"]["owners"].single()
        kept["name"].asText() shouldBe "Примерен Собственик"
        kept["supersededAt"].isTextual shouldBe true
        kept["supersededBy"].asText() shouldBe preparer.sub
        delete("$path/owners/$ownerId", preparer, less.ifMatch()).status shouldBe 404
        patch("$path/owners/$ownerId", preparer, less.ifMatch(), mapOf("supersededAt" to null)).status shouldBe 404

        val gone = delete("$path/documents/$documentId", preparer, less.ifMatch())
        gone.body!!["data"]["documents"].single()["supersededAt"].isTextual shouldBe true
        val again = addPart("$path/documents", preparer, gone.ifMatch(), mapOf("documentId" to documentId, "kind" to "other"))
        again.status shouldBe 201
        again.body!!["data"]["documents"].map { it.has("supersededAt") } shouldContainExactly listOf(true, false)
        addPart("$path/documents", preparer, again.ifMatch(), mapOf("documentId" to documentId, "kind" to "other")).code shouldBe
            "duplicate"
        val sent =
            addPart(
                "$path/owners",
                preparer,
                again.ifMatch(),
                owner + mapOf("supersededAt" to FIXED_INSTANT.toString(), "supersededBy" to "someone"),
            )
        sent.body!!["data"]["owners"][0].has("supersededAt") shouldBe false
    }

    @Test
    fun `a round is sealed at rest and never changes`() {
        val firm = newFirm()
        val open = reopened(accountant(firm), accountant(firm))
        val rows = inFirm(firm) { jdbc.sql("select aml_round::text from aml_round").query(String::class.java).list() }
        rows.size shouldBe 1
        val payload =
            inFirm(firm) {
                jdbc.sql("select payload from sealed_content where record_type = 'aml_round'").query(String::class.java).single()
            }
        listOf(rows.single(), payload).forEach {
            it shouldNotContain "Примерен"
            it shouldNotContain "0000000000"
            it shouldNotContain "simple"
        }
        inFirm(firm) { jdbc.sql("update aml_round set round = 9").update() } shouldBe 0
        inFirm(newFirm()) { jdbc.sql("select count(*) from aml_round").query(Int::class.java).single() } shouldBe 0
        get("aml-files/${open.id}/history", accountant(firm)).body!!.toString() shouldNotContain "Примерен"
    }

    @Test
    fun `the rounds, their sealed content and the alerts go with the file at the end of its period`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val client = someone()
        val open = reopened(preparer, accountant(firm), client)
        inFirm(firm) {
            jdbc
                .sql(
                    "insert into aml_id_alert (firm_id, aml_file_id, document_id, threshold, sent_at) " +
                        "values (cast(? as uuid), cast(? as uuid), cast(? as uuid), '30', now())",
                ).params(firm, open.id, someone())
                .update()
        }
        val event =
            ClientStatusChanged(UUID.randomUUID(), ENDED, UUID.fromString(firm), null, UUID.fromString(client), "client", "former")
        practice.onClientStatusChanged(
            Event(PracticeEvents.CLIENT_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
        while (retention.runOnce(BATCH) == BATCH) {
            // other tests' files may be past their retention as well
        }
        get("aml-files/${open.id}", preparer).status shouldBe 404
        get("aml-files/${open.id}/rounds", preparer).status shouldBe 404
        listOf("aml_round", "sealed_content", "aml_id_alert", "record_activity").forEach { table ->
            inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() } shouldBe 0
        }
    }

    private companion object {
        const val BATCH = 50

        /** Long enough ago that the period is over whatever day the tests run. */
        val ENDED: Instant = Instant.parse("2015-03-10T22:30:00Z")
    }
}
