package bg.taxfiller.filing

import bg.taxfiller.filing.client.BundledPacks
import bg.taxfiller.filing.client.RegistryCountryRules
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import bg.taxfiller.web.ProblemException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test

/**
 * CY11: the details and identifier checks of a case come from its country's adapter (found through the registry, BG on
 * the run-time class path, XT on the test class path) with the bundled pack of its year; this service has none of its own.
 */
class CountryRulesTest {
    private val rules = RegistryCountryRules(JurisdictionRegistry.load(), BundledPacks())
    private val bg2026 = EngineJurisdiction("BG", 2026)
    private val bg2025 = EngineJurisdiction("BG", 2025)
    private val synthetic = Synthetic(51)

    @Test
    fun `BG details of both years are checked with the pack's details schema and the API's codes`() {
        for (year in listOf(bg2026, bg2025)) {
            rules.schema(year).schemaVersion shouldBe 1
            val problems = rules.detailsProblems(year, mapOf("egn" to "1234567890", "taxResidence" to "MARS", "firstName" to "Ана"))
            problems.map { it.field to it.code } shouldContainExactly listOf("egn" to "invalid_egn", "taxResidence" to "invalid_residence")
            rules.detailsProblems(year, mapOf("egn" to synthetic.egn(), "iban" to synthetic.bulgarianIban())).shouldBeEmpty()
        }
    }

    @Test
    fun `identifiers are normalised and named by the country's schemes`() {
        val ids = rules.identifiers(bg2026)
        val egn = synthetic.egn()
        val lnch = synthetic.lnch()
        ids.normalise(IdentifierKind.PERSONAL_ID, " ${egn.take(4)} ${egn.drop(4)} ") shouldBe egn
        ids.scheme(IdentifierKind.PERSONAL_ID, egn) shouldBe "egn"
        ids.scheme(IdentifierKind.PERSONAL_ID, lnch) shouldBe "lnch"
        ids.normalise(IdentifierKind.COMPANY_ID, synthetic.eik()) shouldNotBe null
        ids.normalise(IdentifierKind.PERSONAL_ID, "0000000001") shouldBe null
        val iban = synthetic.bulgarianIban()
        ids.normalise(IdentifierKind.IBAN, iban.lowercase().chunked(4).joinToString(" ")) shouldBe iban
    }

    @Test
    fun `a fictional test country brings its own identifier scheme and details rules`() {
        val xt = EngineJurisdiction("XT", 2026)
        val ids = rules.identifiers(xt)
        ids.normalise(IdentifierKind.PERSONAL_ID, "123 455") shouldBe "123455"
        ids.scheme(IdentifierKind.PERSONAL_ID, "123455") shouldBe "xtin"
        ids.normalise(IdentifierKind.PERSONAL_ID, synthetic.egn()) shouldBe null
        rules.detailsProblems(xt, mapOf("personalId" to "123456")).map { it.field to it.code } shouldContainExactly
            listOf("personalId" to "invalid_personal_id")
    }

    @Test
    fun `a country or year without an adapter or a pack is not supported`() {
        for (jurisdiction in listOf(EngineJurisdiction("DE", 2026), EngineJurisdiction("BG", 2019), EngineJurisdiction("BGR", 2026))) {
            shouldThrow<ProblemException> { rules.detailsProblems(jurisdiction, emptyMap()) }.code shouldBe "jurisdiction_not_supported"
        }
        shouldThrow<ProblemException> { rules.identifiers(EngineJurisdiction("DE", 2026)) }.code shouldBe "jurisdiction_not_supported"
    }

    @Test
    fun `bundled packs carry the released checksum`() {
        val pack = BundledPacks().current(JurisdictionKey.of("BG", 2025))
        pack.header.version shouldStartWith "2025."
        pack.checksum.length shouldBe 64
    }
}
