package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.model.Missing

/** What one run produced: the computation, and the details it could not find (feeds `missing`). */
data class Calculation(
    val computation: Computation,
    val missingDetails: List<Missing>,
)
