package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ConsumerContract
import bg.taxfiller.practice.model.ConsumerLine
import bg.taxfiller.practice.model.ConsumerMath
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.PriceBasis
import bg.taxfiller.practice.model.SettledLine
import bg.taxfiller.practice.model.ValidationFailedException
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * What a consumer pays per line after a withdrawal (V44, ЗЗП чл. 55 `[verify]`): nothing when the work waited for the period
 * to end; after an early start, a recurring service by the time served of its first period, a single piece of work by the
 * part the firm says was done, a metered price by the units done (this service does not know them, so no amount).
 */
object ConsumerSettlement {
    private val ZERO = BigDecimal("0.00")
    private val HUNDRED = BigDecimal(100)
    private const val MONTHS_A_QUARTER = 3L

    fun at(
        lines: List<ConsumerLine>,
        contract: ConsumerContract,
        at: Instant,
        zone: ZoneId,
    ): List<SettledLine> =
        lines.map { line ->
            // nothing was done before the engagements were made, whatever held them (V44, V47)
            val begun = contract.startedAt ?: at
            val start = maxOf(begun, line.from?.atStartOfDay(zone)?.toInstant() ?: begun)
            val payable =
                when {
                    !at.isAfter(start) -> ZERO
                    line.basis == PriceBasis.BY_TIME -> ConsumerMath.forTime(line.gross, start, endOf(line, start, zone), at)
                    else -> null
                }
            SettledLine(line.index, line.basis, line.gross, null, payable)
        }

    /** Nothing waits for the firm: a metered line has no amount and needs none here. */
    fun complete(lines: List<SettledLine>): Boolean = lines.none(::waits)

    /** [lines] with the firm's [percents] by line index: one for each line that waits (400 `required`), 0 to 100, for no other line. */
    fun performed(
        lines: List<SettledLine>,
        percents: Map<Int, BigDecimal>,
    ): List<SettledLine> {
        val waiting = lines.filter(::waits).map { it.index }.toSet()
        val problems = (waiting - percents.keys).map { FieldProblem("lines[$it]", "required") }.toMutableList()
        percents.forEach { (index, percent) ->
            if (index !in waiting) problems += FieldProblem("lines[$index]", "not_allowed")
            if (percent.signum() < 0 || percent > HUNDRED) problems += FieldProblem("lines[$index].performedPercent", "out_of_range")
        }
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        return lines.map { line ->
            val percent = percents[line.index] ?: return@map line
            line.copy(performedPercent = percent, payable = ConsumerMath.forWork(line.price, percent))
        }
    }

    fun saysTheSame(
        lines: List<SettledLine>,
        percents: Map<Int, BigDecimal>,
    ): Boolean {
        val said = lines.mapNotNull { line -> line.performedPercent?.let { line.index to it } }.toMap()
        return said.keys == percents.keys && said.all { (index, percent) -> percent.compareTo(percents.getValue(index)) == 0 }
    }

    private fun waits(line: SettledLine): Boolean = line.basis == PriceBasis.BY_WORK && line.payable == null

    /** The end of the first period from [start], or of the line's own term when that is sooner. */
    private fun endOf(
        line: ConsumerLine,
        start: Instant,
        zone: ZoneId,
    ): Instant {
        val from = start.atZone(zone)
        val period =
            when (line.recurrence) {
                "monthly" -> from.plusMonths(1)
                "quarterly" -> from.plusMonths(MONTHS_A_QUARTER)
                else -> from.plusYears(1)
            }.toInstant()
        val term = line.to?.let { endOfDay(it, zone) }?.takeIf { it.isAfter(start) }
        return if (term != null && term.isBefore(period)) term else period
    }

    private fun endOfDay(
        day: LocalDate,
        zone: ZoneId,
    ): Instant = day.plusDays(1).atStartOfDay(zone).toInstant()
}
