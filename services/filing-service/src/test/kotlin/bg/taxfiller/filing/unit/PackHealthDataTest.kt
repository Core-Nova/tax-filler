package bg.taxfiller.filing.unit

import bg.taxfiller.filing.client.BundledPacks
import bg.taxfiller.filing.client.PackHealthData
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.HealthDataKeys
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** V35: the health keys come from the packs' own marks, per jurisdiction, instead of filing's configuration. */
class PackHealthDataTest {
    private val bundled = PackHealthData(BundledPacks())

    /** What filing's setting `health-data.countries.BG` said before V35 (V13), now marked by both BG packs. */
    private val bulgarian =
        HealthDataKeys(
            answers = mapOf("L2" to setOf("no"), "L3" to setOf("no")),
            details = mapOf("children.disabled_count" to setOf("0")),
        )

    @Test
    fun `both Bulgarian packs mark the same keys and none values the configuration had`() {
        bundled.of(EngineJurisdiction("BG", 2026)) shouldBe bulgarian
        bundled.of(EngineJurisdiction("BG", 2025)) shouldBe bulgarian
    }

    @Test
    fun `another country's marks are read the same way, with the none values its pack and its types give`() {
        val marked = PackHealthData(BundledPacks("/health-marks")).of(EngineJurisdiction("XT", 2026))
        marked.answers shouldBe mapOf("H1" to setOf("0"), "H2" to emptySet())
        marked.details shouldBe mapOf("care.paid" to setOf("0"), "care.needed" to setOf("false"))
        marked.documentTypes shouldBe setOf("disability_paper")
        marked.isHealthAnswer("H1", "0") shouldBe false
        marked.isHealthAnswer("H2", "no") shouldBe true
        marked.isHealthAnswer("W1", "yes") shouldBe false
        marked.isHealthDetail("care.needed", false) shouldBe false
        marked.isHealthDetail("care.needed", true) shouldBe true
    }

    @Test
    fun `a pack without marks or a jurisdiction without a bundled pack has no health keys`() {
        bundled.of(EngineJurisdiction("XT", 2026)) shouldBe HealthDataKeys()
        bundled.of(EngineJurisdiction("BG", 2019)) shouldBe HealthDataKeys()
        bundled.of(EngineJurisdiction("bg-x", 2026)) shouldBe HealthDataKeys()
    }
}
