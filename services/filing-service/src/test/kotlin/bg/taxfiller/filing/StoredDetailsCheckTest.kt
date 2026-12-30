package bg.taxfiller.filing

import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.get
import java.time.LocalDate
import java.util.UUID

/**
 * Details saved before the country's adapter refused a child whose age gives no relief (`child_age_not_eligible`): the
 * stored child is a thing to correct, and the return is not prepared while it stands. The case is of 2026.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class StoredDetailsCheckTest : StatusTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)

        const val CODE = "child_age_not_eligible"
        val NINETEEN: LocalDate = LocalDate.of(2007, 5, 1)
        val TURNS_EIGHTEEN: LocalDate = LocalDate.of(2008, 5, 1)
    }

    @Autowired lateinit var details: TaxpayerDetailsRepository

    @Autowired lateinit var mapper: TaxpayerDetailsMapper

    /** A complete case with a child stored past the check of the save, as before the rule. */
    private fun caseWithChild(
        owner: String,
        born: LocalDate,
        change: ChildDetails.() -> ChildDetails = { this },
    ): TaxCase {
        val case = completeCase(owner)
        val child =
            ChildDetails(
                firstName = "Дете",
                lastName = "Тестово",
                personalId = Synthetic(51).child(born).egn,
                residence = "BG",
                role = "parent",
                notInStateCare = true,
            ).change()
        val stored = mapper.toModel(details.find(case.id)!!)
        val old = stored.copy(children = listOf(child), details = stored.details + ("children.count" to "1"))
        details.save(mapper.toRow(case.id, old, UUID.fromString(owner)))
        return case
    }

    private fun get(
        case: TaxCase,
        owner: String,
        path: String,
    ): JsonNode {
        val answer = mvc.get("/v1/cases/${case.id}/$path") { header("Authorization", bearer(owner)) }.andExpect { status { isOk() } }
        return json.readTree(answer.andReturn().response.getContentAsString(Charsets.UTF_8))
    }

    private fun refused(
        case: TaxCase,
        owner: String,
        to: String,
    ) = transition(case.id, bearer(owner), to).andExpect {
        status { isConflict() }
        jsonPath("$.code") { value("case_not_complete") }
        jsonPath("$.reason") { value(CODE) }
    }

    @Test
    fun `a stored child aged 19 is listed to correct and the return is not prepared`() {
        val owner = user()
        val case = caseWithChild(owner, NINETEEN)

        val entry = get(case, owner, "missing")["missing"].single()
        entry["kind"].asText() shouldBe "DETAIL"
        entry["key"].asText() shouldBe "children[0].personalId"
        entry["refs"].map { it.asText() } shouldBe listOf("problem:$CODE")
        listOf("bg", "en").forEach { entry["reason"][it].asText().isNotEmpty() shouldBe true }
        // the live estimate is still shown
        get(case, owner, "computation")["caseVersion"].asInt() shouldBe case.version

        refused(case, owner, "ready_for_review")
        // reviewed before the rule: the last step refuses it as well
        setStatus(case.id, CaseStatus.READY_FOR_REVIEW)
        refused(case, owner, "prepared")
        refused(case, owner, "awaiting_client_approval")
        statusOf(case.id) shouldBe "ready_for_review"
    }

    @Test
    fun `a child who turned 18 in the tax year passes up to prepared`() {
        val owner = user()
        val case = caseWithChild(owner, TURNS_EIGHTEEN)
        get(case, owner, "missing")["missing"].shouldBeEmpty()
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, bearer(owner), "prepared").andExpect { status { isOk() } }
    }

    @Test
    fun `stored details that fail another check never blocked a return and still do not`() {
        val owner = user()
        val case = caseWithChild(owner, TURNS_EIGHTEEN) { copy(role = null, notInStateCare = null) }
        get(case, owner, "missing")["missing"].shouldBeEmpty()
        transition(case.id, bearer(owner), "ready_for_review").andExpect { status { isOk() } }
        transition(case.id, bearer(owner), "prepared").andExpect { status { isOk() } }
    }

    @Test
    fun `a filed or closed return is read as it was filed`() {
        val owner = user()
        val case = caseWithChild(owner, NINETEEN)
        listOf(CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CLOSED).forEach {
            setStatus(case.id, it)
            get(case, owner, "missing")["missing"].shouldBeEmpty()
        }
    }

    @Test
    fun `a prepared return can still be marked filed, since the person did file it`() {
        val owner = user()
        val case = caseWithChild(owner, NINETEEN)
        get(case, owner, "computation")
        setStatus(case.id, CaseStatus.PREPARED)
        transition(case.id, bearer(owner), "filed").andExpect { status { isOk() } }
    }
}
