package bg.taxfiller.filing.unit

import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.DisabilityDecision
import bg.taxfiller.filing.model.EngineCaseInput
import bg.taxfiller.filing.model.HealthConsent
import bg.taxfiller.filing.model.HealthDataKeys
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.filing.repository.HealthConsentRepository
import bg.taxfiller.filing.service.HealthDataService
import bg.taxfiller.web.ProblemException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Instant
import java.util.UUID

/** V13: which answers and details are health data, and the rule that uses them only with the `health_data` consent. */
class HealthDataTest {
    private val keys =
        HealthDataKeys(
            answers = mapOf("L2" to setOf("no"), "L3" to setOf("no")),
            details = mapOf("children.disabled_count" to setOf("0")),
        )
    private val consents = mock(HealthConsentRepository::class.java)
    private val case = aCase()
    private val input =
        EngineCaseInput(
            answers = mapOf("L3" to "yes", "L2" to "no", "S1" to "employment"),
            items = emptyList(),
            details = mapOf("children.disabled_count" to "1", "children.count" to "2"),
        )

    private fun service(flagOn: Boolean) = HealthDataService(consents, { keys }, FixedFlags(flagOn))

    private fun consent(decision: String) = HealthConsent(case.taxpayerId, decision, "1", Instant.parse("2027-01-10T08:00:00Z"))

    @Test
    fun `an answer or detail is health data unless it says none`() {
        keys.isHealthAnswer("L3", "yes") shouldBe true
        keys.isHealthAnswer("L3", "no") shouldBe false
        keys.isHealthAnswer("S1", "yes") shouldBe false
        keys.isHealthDetail("children.disabled_count", "1") shouldBe true
        keys.isHealthDetail("children.disabled_count", "0") shouldBe false
        keys.isHealthDetail("children.disabled_count", 0) shouldBe false
        keys.isHealthAnswer("L2", null) shouldBe false
        keys.answerKeys shouldBe setOf("L2", "L3")
    }

    @Test
    fun `a child's disability marks are health data and are cleared without touching the rest`() {
        val marked = ChildDetails(firstName = "Тест", disabled = true, disabilityDecision = DisabilityDecision(number = "1"))
        val details = TaxpayerDetails(children = listOf(marked), details = mapOf("children.disabled_count" to "1", "children.count" to "1"))
        keys.holdsHealthData(details) shouldBe true
        val cleared = keys.withoutHealthData(details)
        cleared.children.single() shouldBe ChildDetails(firstName = "Тест")
        cleared.details shouldBe mapOf("children.count" to "1")
        keys.holdsHealthData(cleared) shouldBe false
        keys.holdsHealthData(TaxpayerDetails(details = mapOf("children.disabled_count" to "0"))) shouldBe false
    }

    @Test
    fun `with the flag off everything passes as before`() {
        val service = service(flagOn = false)
        service.checkAnswer(case, "L3", "yes")
        service.forEngine(case, input) shouldBe input
    }

    @Test
    fun `with the flag on and no consent the health answer is refused and the engine input loses it`() {
        val service = service(flagOn = true)
        val refused = shouldThrow<ProblemException> { service.checkAnswer(case, "L3", "yes") }
        refused.code shouldBe "health_consent_required"
        service.checkAnswer(case, "L3", "no")
        service.checkAnswer(case, "S1", "employment")
        val stripped = service.forEngine(case, input)
        stripped.answers shouldBe mapOf("L2" to "no", "S1" to "employment")
        stripped.details shouldBe mapOf("children.count" to "2")
    }

    @Test
    fun `a withdrawn consent counts as none, a given one lets everything through`() {
        val service = service(flagOn = true)
        `when`(consents.find(case.taxpayerId)).thenReturn(consent(HealthConsent.WITHDRAWN))
        shouldThrow<ProblemException> { service.checkAnswer(case, "L3", "yes") }
        `when`(consents.find(case.taxpayerId)).thenReturn(consent(HealthConsent.GIVEN))
        service.checkAnswer(case, "L3", "yes")
        service.forEngine(case, input) shouldBe input
    }

    @Test
    fun `a case held by an accountant workspace is left to the firm`() {
        val service = service(flagOn = true)
        val firmCase = case.copy(workspaceId = UUID.randomUUID())
        service.checkAnswer(firmCase, "L3", "yes")
        service.forEngine(firmCase, input) shouldBe input
    }
}
