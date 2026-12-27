package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.AdvanceTaxQuarter
import bg.taxfiller.engine.model.PackNote
import bg.taxfiller.engine.model.RuleFinding
import bg.taxfiller.jurisdiction.LocalText

/** The form the quarters are declared on. [fileAvailable] is always false and [fileNote] says why, for the person to read. */
data class AdvanceTaxForm(
    val code: String,
    val name: LocalText,
    val legalRef: String,
    val fileAvailable: Boolean,
    val fileNote: LocalText,
    val filingNote: LocalText,
)

/** A person's advance tax by quarter (`POST .../advance-tax/compute`, TX23). */
data class AdvanceTaxResponse(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val blocked: Boolean,
    val form: AdvanceTaxForm,
    val quarters: List<AdvanceTaxQuarter>,
    val findings: List<RuleFinding>,
    val verify: List<PackNote>,
    val notChecked: List<PackNote>,
)
