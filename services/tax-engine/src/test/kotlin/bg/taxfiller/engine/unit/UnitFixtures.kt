package bg.taxfiller.engine.unit

import bg.taxfiller.engine.rules.RulePack
import bg.taxfiller.jurisdiction.AdapterRequirement
import bg.taxfiller.jurisdiction.Computation
import bg.taxfiller.jurisdiction.ComputationIssue
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import bg.taxfiller.jurisdiction.PackHeader
import bg.taxfiller.jurisdiction.TaxSummary
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.math.BigDecimal
import java.util.Currency

/** Synthetic fixtures of the unit tests: no pack of the product, no personal data. */
object UnitFixtures {
    private val json = ObjectMapper()

    /** Questions of a made-up tax year 2031; every type the engine knows appears once. */
    const val PACK_YAML =
        """
taxYear: 2031
version: '2031.0.1'
currency: EUR
blocks:
  - { key: b, title: { bg: 'Блок', en: 'Block' } }
questions:
  - key: A1
    block: b
    type: SINGLE
    text: { bg: 'Първи ли?', en: 'First?' }
    options:
      - { value: 'yes', label: { bg: 'Да', en: 'Yes' } }
      - { value: 'no', label: { bg: 'Не', en: 'No' } }
  - key: A2
    block: b
    type: MONEY
    text: { bg: 'Колко?', en: 'How much?' }
    when: { eq: [A1, 'yes'] }
  - key: A3
    block: b
    type: NUMBER
    text: { bg: 'Колко деца?', en: 'How many?' }
    max: 5
  - key: A4
    block: b
    type: PERCENT
    text: { bg: 'Какъв процент?', en: 'What percent?' }
  - key: A5
    block: b
    type: TEXT
    maxLength: 10
    text: { bg: 'Бележка?', en: 'Note?' }
"""

    fun pack(): RulePack = RulePack.parse(PACK_YAML.byteInputStream())

    /** The header of [pack]. */
    fun header(): PackHeader =
        PackHeader(
            key = key2031,
            version = "2031.0.1",
            currency = Currency.getInstance("EUR"),
            languages = listOf("bg", "en"),
            filingDeadline = null,
            adapter = AdapterRequirement.parse("bg@^1"),
        )

    fun tree(text: String): JsonNode = json.readTree(text)

    val key2031: JurisdictionKey = JurisdictionKey.of("BG", 2031)

    val key2032: JurisdictionKey = JurisdictionKey.of("BG", 2032)

    /** A computation with the given headline numbers; everything else empty. */
    fun computation(
        taxDue: String,
        balance: String,
        verify: List<String> = emptyList(),
        issues: List<ComputationIssue> = emptyList(),
        currency: String = "EUR",
    ) = Computation(
        jurisdiction = key2031,
        packVersion = "2031.0.1",
        packChecksum = "abc",
        currency = Currency.getInstance(currency),
        summary = TaxSummary(BigDecimal("1000.00"), BigDecimal(taxDue), BigDecimal(balance)),
        tree = emptyMap(),
        steps = emptyList(),
        issues = issues,
        verify = verify,
        document = Any(),
    )
}

/** A text in Bulgarian and English. */
fun lt(
    bg: String,
    en: String,
): LocalText = LocalText(mapOf("bg" to bg, "en" to en))
