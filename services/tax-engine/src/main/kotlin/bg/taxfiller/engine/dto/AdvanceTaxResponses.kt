package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.AdvanceTaxQuarter
import bg.taxfiller.engine.model.AdvanceTaxQuarterDate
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

/** A kind of income with its statutory expenses; [groupName] is the article's group it is taxed with. */
data class AdvanceTaxKind(
    val code: String,
    val name: LocalText,
    val group: String,
    val groupName: LocalText,
    val expensePercent: String,
    val legalRef: String,
)

/** What the screen of the advance tax is drawn from (`GET .../advance-tax/layout`, TX23). [noAdvance] explains a quarter without a date. */
data class AdvanceTaxLayoutResponse(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val kinds: List<AdvanceTaxKind>,
    val quarters: List<AdvanceTaxQuarterDate>,
    val noAdvance: LocalText,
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
