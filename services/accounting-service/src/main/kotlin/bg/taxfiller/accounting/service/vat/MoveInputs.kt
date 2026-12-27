package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.vat.ComputedReturn
import bg.taxfiller.accounting.model.vat.Filing
import bg.taxfiller.accounting.model.vat.PeriodStatus
import bg.taxfiller.accounting.model.vat.ReturnFile
import bg.taxfiller.accounting.service.FieldErrors
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.ActivityLog
import java.security.MessageDigest
import java.time.Instant
import java.time.LocalDate
import java.util.HexFormat

/** Reads the fields the moves of a VAT month ask for; 400 on `input.<field>` when one does not fit. */
internal object MoveInputs {
    private const val NUMBER_MAX = 40

    fun filing(
        input: Map<String, String?>,
        by: String,
        now: Instant,
    ): Filing {
        val number = input[PeriodStatus.INCOMING_NUMBER]?.trim().orEmpty()
        val day = input[PeriodStatus.FILED_ON]?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
        val errors = FieldErrors()
        errors.require(number.isNotEmpty(), "input.${PeriodStatus.INCOMING_NUMBER}", "required")
        errors.require(number.length <= NUMBER_MAX, "input.${PeriodStatus.INCOMING_NUMBER}", "too_long")
        errors.require(day != null && !day.isAfter(AbsenceCover.dayOf(now)), "input.${PeriodStatus.FILED_ON}", "invalid")
        errors.throwIfAny()
        return Filing(number, day!!, by)
    }

    fun reason(input: Map<String, String?>): String {
        val reason = input[PeriodStatus.REASON]?.trim().orEmpty()
        if (reason.isEmpty()) throw ValidationFailedException("input.${PeriodStatus.REASON}", "required")
        if (reason.length > ActivityLog.NOTE_MAX) throw ValidationFailedException("input.${PeriodStatus.REASON}", "too_long")
        return reason
    }
}

/** SHA-256 over what a month was closed with, so a later change of a stored row can be seen. */
internal object Checksums {
    fun sha256(content: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content))

    /** Over the pack, every cell in the order of the form and the files by name: independent of how JSON is written. */
    fun ofReturn(
        result: ComputedReturn,
        files: List<ReturnFile>,
    ): String {
        val lines =
            listOf("pack ${result.packVersion} ${result.packChecksum} ${result.currency}") +
                result.cells.map { "cell ${it.cell} ${it.amount.toPlainString()}" } +
                files.sortedBy { it.name }.map { "file ${it.name} ${it.sha256}" }
        return sha256(lines.joinToString("\n").toByteArray())
    }
}
