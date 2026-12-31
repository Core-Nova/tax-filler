package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.PoaApprovalView
import bg.taxfiller.practice.model.PoaText
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/** The copy of an approved power of attorney the client keeps (V45): the text as approved, then the approval's own data. */
object PoaCopies {
    private val DAY = DateTimeFormatter.ISO_LOCAL_DATE.withZone(ZoneOffset.UTC)
    private const val LINE = "----------"

    /** No name in it: a file name ends up in places its content does not. */
    fun fileName(approvedAt: Instant): String = "palnomoshtno-${DAY.format(approvedAt)}.txt"

    fun document(
        text: PoaText,
        approval: PoaApprovalView,
        withdrawnAt: Instant?,
    ): String {
        val evidence =
            listOfNotNull(
                "Одобрено онлайн от / Approved online by: ${approval.signerName}",
                "Кога (UTC) / When (UTC): ${approval.approvedAt}",
                "SHA-256 на текста / of the text: ${text.hash}",
                withdrawnAt?.let { "Оттеглено (UTC) / Withdrawn (UTC): $it" },
                "Това още не е подпис пред органа. / This is not yet a signature before the authority.",
            )
        return listOf(text.bg, "", text.en, "", LINE, evidence.joinToString("\n"), "").joinToString("\n")
    }
}
