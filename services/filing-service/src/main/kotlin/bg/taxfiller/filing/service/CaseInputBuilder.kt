package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.EngineCaseInput
import bg.taxfiller.filing.model.EngineItem
import bg.taxfiller.filing.model.HealthDataGate
import bg.taxfiller.filing.model.Item
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import org.springframework.stereotype.Component

/**
 * Turns a case into tax-engine's `CaseInput`: stored answers, confirmed items by document, and the computation details;
 * without the health answers and details when the case may not use them (V13, [HealthDataGate]).
 */
@Component
class CaseInputBuilder(
    private val cases: CaseRepository,
    private val items: ItemRepository,
    private val details: TaxpayerDetailsRepository,
    private val health: HealthDataGate,
) {
    fun build(case: TaxCase): EngineCaseInput =
        health.forEngine(
            case,
            EngineCaseInput(
                answers = cases.answers(case.id),
                items = engineItems(items.forCase(case.id)),
                details = details.detailValues(case.id),
                packVersion = case.packVersion ?: case.rulePackVersion,
            ),
        )

    /** One engine item per document. Names, personal numbers and IBANs are left out: the computation never needs them. */
    private fun engineItems(stored: List<Item>): List<EngineItem> =
        stored.groupBy { it.documentId }.map { (documentId, rows) ->
            EngineItem(
                id = documentId.toString(),
                docType = rows.first().docType,
                source = if (rows.first().source == SOURCE_TYPED) "TYPED" else "SCANNED",
                fields = rows.filterNot { identifying(it.key) }.associate { it.key to it.value?.toString() },
            )
        }

    private fun identifying(key: String): Boolean = IDENTIFYING_SUFFIXES.any { key == it || key.endsWith("_$it") }

    private companion object {
        const val SOURCE_TYPED = "typed"
        val IDENTIFYING_SUFFIXES = listOf("name", "egn", "iban")
    }
}
