package bg.taxfiller.compliance

import bg.taxfiller.compliance.model.RecordKinds
import bg.taxfiller.compliance.model.RiskAnswers
import bg.taxfiller.compliance.model.ScreeningRequest
import bg.taxfiller.compliance.service.ManualScreening
import bg.taxfiller.compliance.service.PlaceholderRiskScoring
import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, "bg.taxfiller.compliance")
    }

    @Test
    fun `every endpoint declares what it needs`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.compliance")
    }

    @Test
    fun `every record type is known by the type its routes check`() {
        RecordKinds.ALL.of("aml_file")?.type shouldBe "aml_file"
    }

    @Test
    fun `the placeholder scoring follows the demo's weights`() {
        val scoring = PlaceholderRiskScoring()
        scoring.rate(RiskAnswers("bg", "no", "no", "simple")).rating shouldBe "low"
        scoring.rate(RiskAnswers("NL", "no", "no", "simple")).rating shouldBe "medium"
        val high = scoring.rate(RiskAnswers("NL", "yes", "no", "complex"))
        high.rating shouldBe "high"
        high.reasons shouldContainExactly listOf("country", "cash", "owners")
    }

    @Test
    fun `a politically exposed person is always a high rating, whatever the other answers score`() {
        val scoring = PlaceholderRiskScoring()
        val alone = scoring.rate(RiskAnswers("BG", "no", "yes", "simple"))
        alone.rating shouldBe "high"
        alone.reasons shouldContainExactly listOf("pep")
        for (country in listOf("BG", "NL")) {
            for (cash in listOf("no", "yes")) {
                for (owners in listOf("simple", "complex")) {
                    scoring.rate(RiskAnswers(country, cash, "yes", owners)).rating shouldBe "high"
                }
            }
        }
    }

    @Test
    fun `screening is manual, whoever records the check answers for it`() {
        val outcome = ManualScreening().screen(ScreeningRequest(UUID.randomUUID(), UUID.randomUUID(), "member-sub"))
        outcome.method shouldBe "manual"
        outcome.checkedBy shouldBe "member-sub"
    }
}
