package bg.taxfiller.engine.model

import bg.taxfiller.jurisdiction.LocalText
import java.time.LocalDate

/** What a broken rule means: it must be corrected before filing, or a person decides (TX13, TX23). */
enum class RuleSeverity { BLOCKS_FILING, WARNING }

/**
 * One broken rule of the company tax or the advance tax (TX13, TX23). Says where, never what: [ref] is the caller's id of an entry
 * (or a period), [field] a field of the request. No amount and no name.
 */
data class RuleFinding(
    val code: String,
    val severity: RuleSeverity,
    val ref: String?,
    val field: String?,
    val text: LocalText,
    val legalRef: String?,
)

/** A date of the deadline engine: [due] by the act, [effectiveDue] the working day it ends on (null without a holiday calendar). */
data class RuleDueDate(
    val ruleKey: String,
    val title: LocalText,
    val period: String,
    val due: LocalDate,
    val effectiveDue: LocalDate?,
    val legalRef: String,
)
