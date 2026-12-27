package bg.taxfiller.engine.mapper

import bg.taxfiller.engine.dto.AdvanceTaxKind
import bg.taxfiller.engine.dto.AdvanceTaxLayoutResponse
import bg.taxfiller.engine.model.AdvanceTaxQuarterDate
import bg.taxfiller.engine.model.AdvanceTaxStatus
import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.rules.advancetax.AdvanceTaxPack

/** The advance tax rules a call used, with the version and checksum of their pack. */
data class AdvanceTaxSource(
    val version: String,
    val checksum: String,
    val pack: AdvanceTaxPack,
)

/** The pack's lists as the answer of the API (TX23). */
object AdvanceTaxMapper {
    fun layout(
        source: AdvanceTaxSource,
        quarters: List<AdvanceTaxQuarterDate>,
    ): AdvanceTaxLayoutResponse {
        val main = source.pack.main
        val groups = main.groups.associateBy { it.key }
        return AdvanceTaxLayoutResponse(
            taxYear = main.taxYear,
            currency = main.currency,
            packVersion = source.version,
            packChecksum = source.checksum,
            kinds =
                main.kinds.map {
                    AdvanceTaxKind(
                        code = it.code,
                        name = it.name,
                        group = it.group,
                        groupName = groups.getValue(it.group).name,
                        expensePercent = Amounts.percentText(it.expensePercent),
                        legalRef = it.legalRef,
                    )
                },
            quarters = quarters,
            noAdvance = main.statuses.getValue(AdvanceTaxStatus.NO_ADVANCE_BY_LAW),
        )
    }
}
