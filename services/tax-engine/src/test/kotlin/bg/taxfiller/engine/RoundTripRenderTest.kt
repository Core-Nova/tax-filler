package bg.taxfiller.engine

import bg.taxfiller.engine.rules.Adapters
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.ComputationService
import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.jurisdiction.PrintRequest
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant

/**
 * M05, render half of the round trip: prints golden cases to form 2001 with the code path the product uses (the engine's
 * computation, the adapter's `FormPrinter` found through the registry, the pack's texts) and writes, per case, the PDF
 * and a `<case>.json` with the golden expectations and the printed rows. Runs only when the environment variable
 * `ROUNDTRIP_OUT` names a folder (`pnpm test:roundtrip` sets it); the Python half (`tests/roundtrip`) reads the PDFs back
 * with document-service. Synthetic cases only; nothing here depends on the clock.
 */
class RoundTripRenderTest {
    @Test
    fun `selected golden cases are printed to PDF and written with their expectations`() {
        val out = System.getenv(OUT_ENV)
        assumeTrue(!out.isNullOrBlank(), "$OUT_ENV is not set: the round-trip render runs through pnpm test:roundtrip")
        val dir = Files.createDirectories(Path.of(out))
        val chosen = GoldenCasesTest.cases().filter { it.name in CASES }
        check(chosen.size == CASES.size) { "golden cases missing: ${CASES - chosen.map { it.name }.toSet()}" }
        chosen.forEach { write(dir, it) }
    }

    private fun write(
        dir: Path,
        case: GoldenCase,
    ) {
        val key = PackPaths.of(case.taxYear)
        val computation = service.compute(key, case.input)
        val document = mapper.valueToTree<JsonNode>(computation.document)
        val request =
            PrintRequest(
                jurisdiction = key,
                documentId = "00000000-0000-4000-8000-0000000000%02d".format(case.taxYear % 100),
                caseVersion = 1,
                packVersion = computation.packVersion,
                currency = computation.currency.currencyCode,
                createdAt = Instant.parse("${case.taxYear + 1}-03-01T08:00:00Z"),
                snapshotSha256 = "0".repeat(SHA_LENGTH),
                snapshot =
                    mapper.convertValue(
                        mapOf("taxYear" to case.taxYear, "currency" to computation.currency.currencyCode, "computation" to document),
                        MAP_TYPE,
                    ),
            )
        val printed = registry.formPrinter(key).print(packs.jurisdictionPack(key), request)
        val id = "${case.taxYear}-${slug(case.name.removePrefix("${case.taxYear}: "))}"
        Files.write(dir.resolve("$id.pdf"), printed.bytes)
        val meta =
            mapOf(
                "id" to id,
                "name" to case.name,
                "taxYear" to case.taxYear,
                "currency" to computation.currency.currencyCode,
                "expected" to case.expected,
                "appendices" to document.path("appendices"),
                "formRows" to document.path("formRows"),
            )
        Files.writeString(dir.resolve("$id.json"), mapper.writerWithDefaultPrettyPrinter().writeValueAsString(meta) + "\n")
    }

    private fun slug(name: String): String {
        val dashed = name.lowercase().replace(Regex("[^a-z0-9]+"), "-")
        return dashed.trim('-').take(MAX_SLUG)
    }

    companion object {
        const val OUT_ENV = "ROUNDTRIP_OUT"
        private const val SHA_LENGTH = 64
        private const val MAX_SLUG = 40

        /** Golden cases of BG 2025 and 2026: an employee with children and a freelancer in each year, plus the two-child case. */
        val CASES =
            setOf(
                "2025: Employee with one child, relief not applied by the employer",
                "2025: Freelancer with a civil contract",
                "Employee with one employer who did not apply the children relief",
                "Freelancer with a civil contract",
                "Employee with rent from a person (half share) and two children",
            )
        private val MAP_TYPE = object : com.fasterxml.jackson.core.type.TypeReference<Map<String, Any?>>() {}
        private val mapper = ObjectMapper().registerKotlinModule().enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
        private val packs = RulePacks()
        private val registry = JurisdictionRegistry.load(countries = setOf(CountryCode.of("BG")))
        private val service = ComputationService(Adapters(registry, packs), packs)
    }
}
