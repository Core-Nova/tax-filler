package bg.taxfiller.engine.mapper

import bg.taxfiller.engine.dto.AmountHint
import bg.taxfiller.engine.rules.ObligationAmount
import bg.taxfiller.engine.rules.ObligationPack
import bg.taxfiller.jurisdiction.PackParameter
import java.time.LocalDate

/** The numbers of `obligations.yaml` on one [day]; one with a `parameter` is read through [parameter]. */
class AmountHints(
    private val pack: ObligationPack,
    private val currency: String,
    private val day: LocalDate,
    private val parameter: (String) -> PackParameter?,
) {
    /** The amounts named by [keys]; one with no value on the day is left out. */
    fun of(keys: List<String>): List<AmountHint> =
        keys.mapNotNull { key -> pack.amounts.firstOrNull { it.key == key && it.covers(day) }?.let(::hint) }

    private fun hint(a: ObligationAmount): AmountHint? {
        val fromPack = a.parameter?.let(parameter)
        val value = a.value ?: fromPack?.value ?: return null
        return AmountHint(
            key = a.key,
            title = a.title,
            value = if (a.percent) value.stripTrailingZeros().toPlainString() else value.setScale(2).toPlainString(),
            unit = if (a.percent) "percent" else currency,
            legalRef = a.legalRef,
            verify = if (a.parameter == null) a.verify else fromPack?.provisional != false,
        )
    }
}
