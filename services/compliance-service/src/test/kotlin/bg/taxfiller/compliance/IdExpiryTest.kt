package bg.taxfiller.compliance

import bg.taxfiller.compliance.service.IdExpiryService
import bg.taxfiller.compliance.service.IdExpiryThreshold
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.LocalDate

/**
 * AF33 (flag `firm.aml_id_expiry`, on here): an `id_card` reference carries `expiresOn`, and the sweep warns the file's
 * preparer and reviewer at 30 days, 7 days and on expiry, once each, ids only. Random ids, no names.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, SWEEP_OFF, "taxfiller.compliance.flags.enabled=firm.compliance,firm.aml_id_expiry"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class IdExpiryTest : ComplianceTestBase() {
    @Autowired lateinit var sweep: IdExpiryService

    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")

    /** A day far from the real one, so files of other tests never fall in the same window. */
    private val today: LocalDate = LocalDate.parse("2031-06-15")

    /** An approved file with one identity document that expires on [expiresOn]; answers the file and the document id. */
    private fun approvedWithId(
        preparer: Member,
        reviewer: Member,
        expiresOn: LocalDate,
    ): Pair<Answer, String> {
        val file = newFile(preparer, low)
        val document = someone()
        val added =
            addPart(
                "aml-files/${file.id}/documents",
                preparer,
                file.ifMatch(),
                mapOf("documentId" to document, "kind" to "id_card", "expiresOn" to expiresOn.toString()),
            )
        added.status shouldBe 201
        added.body!!["data"]["documents"][0]["expiresOn"].asText() shouldBe expiresOn.toString()
        val submitted = move("aml-files/${file.id}", preparer, completeChecks(added, preparer).ifMatch(), "submitted")
        move("aml-files/${file.id}", reviewer, submitted.ifMatch(), "approved").status shouldBe 200
        return file to document
    }

    private fun notices(fileId: String): List<JsonNode> =
        jdbc
            .sql(
                "select payload::text from outbox_event where subject = ? and payload -> 'refs' ->> 'amlFileId' = ? order by created_at, id",
            ).params(NotifyContract.REQUESTED, fileId)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    private fun runOn(day: LocalDate) {
        while (sweep.runOn(day, BATCH) > 0) {
            // other tests' files may be due on that day as well
        }
    }

    @Test
    fun `only an identity document carries an expiry date`() {
        val accountant = accountant(newFirm())
        val file = newFile(accountant, low)
        val refused =
            addPart(
                "aml-files/${file.id}/documents",
                accountant,
                file.ifMatch(),
                mapOf("documentId" to someone(), "kind" to "register_extract", "expiresOn" to "2031-01-01"),
            )
        refused.status shouldBe 400
        refused.body!!["errors"][0]["field"].asText() shouldBe "expiresOn"
        refused.body!!["errors"][0]["code"].asText() shouldBe "not_allowed"
    }

    @Test
    fun `the sweep warns at 30 days, 7 days and on expiry, once each, to the preparer and the reviewer`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val expires = today.plusDays(40)
        val (file, _) = approvedWithId(preparer, reviewer, expires)
        runOn(today)
        notices(file.id).size shouldBe 0

        runOn(expires.minusDays(30))
        runOn(expires.minusDays(29))
        val first = notices(file.id)
        first.map { it["eventKey"].asText() } shouldContainExactly listOf("compliance.aml.id_expiring_30")
        first[0]["recipientAudience"].asText() shouldBe "member"
        first[0]["recipientIds"].map { it.asText() } shouldContainExactlyInAnyOrder listOf(preparer.sub, reviewer.sub)
        first[0]["refs"].fieldNames().asSequence().toList() shouldContainExactlyInAnyOrder listOf("amlFileId", "clientId")

        runOn(expires.plusDays(3))
        runOn(expires.plusDays(4))
        notices(file.id).map { it["eventKey"].asText() } shouldContainExactly
            listOf("compliance.aml.id_expiring_30", "compliance.aml.id_expiring_expired")
    }

    @Test
    fun `an identity document that was superseded is not announced`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val expires = today.plusDays(200)
        val (file, document) = approvedWithId(preparer, reviewer, expires)
        val path = "aml-files/${file.id}"
        val open = move(path, reviewer, get(path, reviewer).ifMatch(), "rereview")
        delete("$path/documents/$document", preparer, open.ifMatch()).status shouldBe 200
        runOn(expires)
        notices(file.id).size shouldBe 0
    }

    @Test
    fun `the thresholds are 30 days, 7 days and the day itself`() {
        val day = LocalDate.parse("2031-01-31")
        IdExpiryThreshold.reached(day, day.minusDays(31)) shouldBe null
        IdExpiryThreshold.reached(day, day.minusDays(30)) shouldBe IdExpiryThreshold.DAYS_30
        IdExpiryThreshold.reached(day, day.minusDays(7)) shouldBe IdExpiryThreshold.DAYS_7
        IdExpiryThreshold.reached(day, day) shouldBe IdExpiryThreshold.EXPIRED
        IdExpiryThreshold.reached(day, day.plusDays(9)) shouldBe IdExpiryThreshold.EXPIRED
    }

    private companion object {
        const val BATCH = 50
    }
}
