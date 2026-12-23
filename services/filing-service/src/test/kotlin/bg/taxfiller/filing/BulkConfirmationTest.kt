package bg.taxfiller.filing

import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.service.ProposalIntake
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.post
import java.util.UUID

/** K19: the documents of an imported trade list (one proposal each, `source: import`) are confirmed in one call. */
abstract class BulkConfirmationTestBase : DocumentsTestBase() {
    @Autowired lateinit var intake: ProposalIntake

    protected fun imported(
        case: TaxCase,
        amount: String = "1200.50",
        year: String = "2026",
    ): UUID {
        val doc = UUID.randomUUID()
        val fields =
            listOf(
                mapOf("key" to "employer_eik", "value" to synthetic.eik(), "confidence" to 1.0, "page" to null, "bbox" to null),
                mapOf("key" to "taxable_income", "value" to amount, "confidence" to 1.0, "page" to null, "bbox" to null),
                mapOf("key" to "tax_year", "value" to year, "confidence" to 1.0, "page" to null, "bbox" to null),
                // a key the type's field list does not have is left out, as the confirm screen leaves it out
                mapOf("key" to "venue", "value" to "XETR", "confidence" to 1.0, "page" to null, "bbox" to null),
            )
        intake.handle("document.extracted", extractedEvent(case, doc, docType = "sb_45_1", fields = fields))
        return doc
    }

    protected fun confirmMany(
        auth: String,
        caseId: UUID,
        ids: List<UUID>,
        ifMatch: Int? = null,
    ): ResultActionsDsl =
        mvc.post("/v1/cases/$caseId/proposals/confirm-many") {
            header("Authorization", auth)
            ifMatch?.let { header("If-Match", "\"$it\"") }
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("documentIds" to ids))
        }
}

@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false", "taxfiller.filing.flags.enabled=documents.broker_csv"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class BulkConfirmationTest : BulkConfirmationTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)
    }

    @Test
    fun `pending proposals are stored with their own values in one version`() {
        val owner = user()
        val case = newCase(owner)
        val first = imported(case)
        val second = imported(case, amount = "300")
        val before = version(case.id)
        confirmMany(bearer(owner), case.id, listOf(first, second, first), before).andExpect {
            status { isOk() }
            jsonPath("$.confirmed.length()") { value(2) }
            jsonPath("$.refused.length()") { value(0) }
            jsonPath("$.case.version") { value(before + 1) }
        }
        proposalStatus(first) shouldBe "confirmed"
        proposalStatus(second) shouldBe "confirmed"
        itemCount(case.id) shouldBe 6
    }

    @Test
    fun `a document not ready is left pending and reported, the others are stored`() {
        val owner = user()
        val case = newCase(owner)
        val good = imported(case)
        val tooPrecise = imported(case, amount = "10.12345")
        val otherYear = imported(case, year = "2025")
        val notArrived = UUID.randomUUID()
        confirmMany(bearer(owner), case.id, listOf(good, tooPrecise, otherYear, notArrived)).andExpect {
            status { isOk() }
            jsonPath("$.confirmed[0]") { value(good.toString()) }
            jsonPath("$.waiting[0]") { value(notArrived.toString()) }
            jsonPath("$.refused[?(@.documentId == '$tooPrecise')].code") { value("invalid_money") }
            jsonPath("$.refused[?(@.documentId == '$tooPrecise')].field") { value("taxable_income") }
            jsonPath("$.refused[?(@.documentId == '$otherYear')].code") { value("proposal_has_warnings") }
        }
        proposalStatus(tooPrecise) shouldBe "pending"
        proposalStatus(otherYear) shouldBe "pending"
        // a second call finds the first one confirmed before and writes nothing new
        val now = version(case.id)
        confirmMany(bearer(owner), case.id, listOf(good)).andExpect {
            jsonPath("$.alreadyConfirmed[0]") { value(good.toString()) }
            jsonPath("$.case.version") { value(now) }
        }
    }

    @Test
    fun `a stale If-Match is 409 and nothing is stored`() {
        val owner = user()
        val case = newCase(owner)
        val doc = imported(case)
        confirmMany(bearer(owner), case.id, listOf(doc), version(case.id) + 5).andExpect { status { isConflict() } }
        proposalStatus(doc) shouldBe "pending"
        itemCount(case.id) shouldBe 0
    }

    @Test
    fun `an empty list is 400 and a stranger gets 404`() {
        val owner = user()
        val case = newCase(owner)
        confirmMany(bearer(owner), case.id, emptyList()).andExpect { status { isBadRequest() } }
        confirmMany(bearer(user()), case.id, listOf(imported(case))).andExpect { status { isNotFound() } }
    }
}

@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class BulkConfirmationFlagOffTest : BulkConfirmationTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)
    }

    @Test
    fun `with the flag off the route is 404 and the proposal stays pending`() {
        val owner = user()
        val case = newCase(owner)
        val doc = imported(case)
        confirmMany(bearer(owner), case.id, listOf(doc)).andExpect { status { isNotFound() } }
        proposalStatus(doc) shouldBe "pending"
    }
}
