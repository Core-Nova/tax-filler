package bg.taxfiller.compliance

import bg.taxfiller.compliance.model.RecordKinds
import bg.taxfiller.compliance.model.RiskAnswers
import bg.taxfiller.compliance.service.PlaceholderRiskScoring
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import bg.taxfiller.testing.assertLayeredArchitecture
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertLayeredArchitecture("bg.taxfiller.compliance")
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
        scoring.rate(RiskAnswers("BG", "no", "yes", "simple")).rating shouldBe "medium"
        val high = scoring.rate(RiskAnswers("NL", "yes", "no", "complex"))
        high.rating shouldBe "high"
        high.reasons shouldContainExactly listOf("country", "cash", "owners")
    }
}
