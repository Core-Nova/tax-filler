package bg.taxfiller.compliance

import bg.taxfiller.compliance.service.RetentionService
import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.PracticeEvents
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.CompletableFuture

/**
 * L1-12 (b) and (c): when an AML file is deleted at the end of its retention, exactly the firm files no other AML file
 * references are released for deletion; a draft that lets go of one only ends its hold.
 */
class EvidenceReleaseTest : ComplianceTestBase() {
    @Autowired lateinit var retention: RetentionService

    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")

    private fun former(
        firm: String,
        clientId: String,
    ) {
        val event =
            ClientStatusChanged(UUID.randomUUID(), ENDED, UUID.fromString(firm), null, UUID.fromString(clientId), "leaving", "former")
        practice.onClientStatusChanged(
            Event(PracticeEvents.CLIENT_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    private fun sweep() {
        while (retention.runOnce(BATCH) == BATCH) {
            // other tests' files may be past their retention as well
        }
    }

    private fun attach(
        file: Answer,
        who: Member,
        documentId: String,
    ): Answer =
        addPart("aml-files/${file.id}/documents", who, file.ifMatch(), mapOf("documentId" to documentId, "kind" to "id_card"))
            .also { it.status shouldBe 201 }

    private fun released(firm: String): List<JsonNode> = outboxWhere(ComplianceEvents.AML_EVIDENCE_RELEASED, "firmId", firm)

    private fun documents(event: JsonNode): List<String> = event["documentIds"].map { it.asText() }

    @Test
    fun `the sweep releases the evidence of the file it deletes, once`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val ids = listOf(someone(), someone())
        val file = attach(attach(newFile(accountant, low, client), accountant, ids[0]), accountant, ids[1])
        former(firm, client)
        released(firm).shouldBeEmpty()
        sweep()
        sweep()
        get("aml-files/${file.id}", accountant).status shouldBe 404
        val event = released(firm).single()
        documents(event) shouldContainExactlyInAnyOrder ids
        event["reason"].asText() shouldBe "retention_ended"
        event["amlFileId"].asText() shouldBe file.id
        event.has("actorId") shouldBe false
        event.has("clientId") shouldBe false
    }

    @Test
    fun `a file without evidence releases nothing`() {
        val firm = newFirm()
        val client = someone()
        newFile(accountant(firm), low, client)
        former(firm, client)
        sweep()
        released(firm).shouldBeEmpty()
    }

    @Test
    fun `evidence shared with another AML file is released with the last one`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val clients = listOf(someone(), someone())
        val shared = someone()
        val own = someone()
        val first = attach(attach(newFile(accountant, low, clients[0]), accountant, shared), accountant, own)
        val second = attach(newFile(accountant, low, clients[1]), accountant, shared)
        former(firm, clients[0])
        sweep()
        released(firm).single().let {
            it["amlFileId"].asText() shouldBe first.id
            documents(it) shouldContainExactly listOf(own)
        }
        former(firm, clients[1])
        sweep()
        released(firm).last().let {
            it["amlFileId"].asText() shouldBe second.id
            documents(it) shouldContainExactly listOf(shared)
        }
    }

    @Test
    fun `two sweeps at once still release what their files share`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val shared = someone()
        repeat(2) {
            val client = someone()
            attach(newFile(accountant, low, client), accountant, shared)
            former(firm, client)
        }
        List(2) { CompletableFuture.runAsync { sweep() } }.forEach { it.join() }
        sweep()
        released(firm).flatMap(::documents) shouldContainExactly listOf(shared)
    }

    @Test
    fun `another firm's reference to the same id keeps nothing here`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val document = someone()
        val stranger = accountant(newFirm())
        attach(newFile(stranger, low), stranger, document)
        attach(newFile(accountant, low, client), accountant, document)
        former(firm, client)
        sweep()
        documents(released(firm).single()) shouldContainExactly listOf(document)
    }

    @Test
    fun `a partner's hold or a longer period keeps the evidence with its file`() {
        val firm = newFirm()
        val partner = partner(firm)
        val held = attach(newFile(partner, low, someone().also { former(firm, it) }), partner, someone())
        put("aml-files/${held.id}/hold", partner, held.ifMatch(), mapOf("reason" to "firm_decision")).status shouldBe 200
        val client = someone()
        val longer = attach(newFile(partner, low, client), partner, someone())
        // test-quality: allow-clock the service takes a 1 January no later than next year's
        val nextYear = LocalDate.now().year + 1
        val wish = mapOf("reason" to "calendar_year", "countFrom" to "$nextYear-01-01")
        put("aml-files/${longer.id}/retention", partner, longer.ifMatch(), wish).status shouldBe 200
        former(firm, client)
        sweep()
        get("aml-files/${held.id}", partner).status shouldBe 200
        get("aml-files/${longer.id}", partner).status shouldBe 200
        released(firm).shouldBeEmpty()
    }

    @Test
    fun `a superseded reference is released with the file, not before`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val client = someone()
        val document = someone()
        val file = attach(newFile(preparer, low, client), preparer, document)
        val path = "aml-files/${file.id}"
        val submitted = move(path, preparer, completeChecks(file, preparer).ifMatch(), "submitted")
        val approved = move(path, reviewer, submitted.ifMatch(), "approved")
        val open = move(path, reviewer, approved.ifMatch(), "rereview")
        delete("$path/documents/$document", preparer, open.ifMatch()).status shouldBe 200
        released(firm).shouldBeEmpty()
        former(firm, client)
        sweep()
        released(firm).single()["reason"].asText() shouldBe "retention_ended"
    }

    @Test
    fun `a draft that lets go of a document, or is deleted, only ends the hold`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val ids = listOf(someone(), someone())
        val file = attach(attach(newFile(accountant, low), accountant, ids[0]), accountant, ids[1])
        val less = delete("aml-files/${file.id}/documents/${ids[0]}", accountant, file.ifMatch())
        less.status shouldBe 200
        released(firm).single().let {
            documents(it) shouldContainExactly listOf(ids[0])
            it["reason"].asText() shouldBe "detached"
            it["actorId"].asText() shouldBe accountant.sub
        }
        delete("aml-files/${file.id}", accountant, less.ifMatch()).status shouldBe 204
        released(firm).last().let {
            documents(it) shouldContainExactly listOf(ids[1])
            it["reason"].asText() shouldBe "detached"
        }
    }

    private companion object {
        const val BATCH = 50

        /** Long enough ago that the five years are over whatever day the tests run. */
        val ENDED: Instant = Instant.parse("2015-03-10T10:00:00Z")
    }
}
