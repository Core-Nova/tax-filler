package bg.taxfiller.accounting.model.month

import java.time.Instant
import java.time.LocalDate

/** Who did a step of a month and when (account ids). */
data class Step(
    val by: String,
    val at: Instant,
)

/** How a month was filed with the tax authority. */
data class Filing(
    val incomingNumber: String,
    val date: LocalDate,
    val by: String,
)

/** What a month (VAT or payroll) or a tax year went through. [closes] counts its snapshots; [filedBefore]: the next filing is a correction. */
data class MonthSteps(
    val checked: Step? = null,
    val approved: Step? = null,
    val closed: Step? = null,
    val filed: Filing? = null,
    val reopenReason: String? = null,
    val closes: Int = 0,
    val filedBefore: Boolean = false,
)
