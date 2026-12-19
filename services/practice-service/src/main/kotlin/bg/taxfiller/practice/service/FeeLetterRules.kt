package bg.taxfiller.practice.service

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.model.FeeLetterLine
import bg.taxfiller.practice.model.FeeLetterMoney
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode
import java.math.BigDecimal
import java.time.LocalDate

/**
 * What a fee-change letter says (AF36), as a pure function of the proposal's data: one line per proposal line whose
 * `fee` differs from its `previousFee`, with the fees as stored (the change already rounded them half up to two
 * places), each in the currency of the year the line starts in (`CurrencyCalendar`, never a constant). The new fee
 * applies from the line's `from`, which may not be earlier than today plus [noticeDays] (400 `notice_period` on
 * `lines[i].from`); a line without a start date is 400 `required`, a previous fee in another currency 400
 * `currency_mismatch`, a fee not in its year's currency 400 `wrong_currency`. Every problem is reported together.
 */
object FeeLetterRules {
    fun lines(
        data: JsonNode,
        today: LocalDate,
        noticeDays: Int,
        currencies: CurrencyCalendar,
    ): List<FeeLetterLine> {
        val problems = mutableListOf<FieldProblem>()
        val result = mutableListOf<FeeLetterLine>()
        data.path(ProposalRules.LINES).forEachIndexed { index, line ->
            if (changed(line)) {
                val before = problems.size
                val from = dateIn(line, ProposalRules.FROM)
                problems += problemsOf(line, from, "${ProposalRules.LINES}[$index]", today.plusDays(noticeDays.toLong()), currencies)
                if (problems.size == before) result += lineOf(data, line, from!!)
            }
        }
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        return result
    }

    private fun changed(line: JsonNode): Boolean {
        val previous = line.path(PREVIOUS).takeIf { it.isObject } ?: return false
        return amount(previous).compareTo(amount(line.path(ProposalRules.FEE))) != 0
    }

    private fun problemsOf(
        line: JsonNode,
        from: LocalDate?,
        path: String,
        earliest: LocalDate,
        currencies: CurrencyCalendar,
    ): List<FieldProblem> {
        val problems = mutableListOf<FieldProblem>()
        val fee = line.path(ProposalRules.FEE)
        when {
            from == null -> problems += FieldProblem("$path.${ProposalRules.FROM}", "required")
            from.isBefore(earliest) -> problems += FieldProblem("$path.${ProposalRules.FROM}", "notice_period")
            fee.path(CURRENCY).asText() != currencies.currencyOf(from.year) ->
                problems +=
                    FieldProblem("$path.fee.$CURRENCY", "wrong_currency")
        }
        if (line.path(PREVIOUS).path(CURRENCY).asText() != fee.path(CURRENCY).asText()) {
            problems += FieldProblem("$path.$PREVIOUS.$CURRENCY", "currency_mismatch")
        }
        return problems
    }

    private fun lineOf(
        data: JsonNode,
        line: JsonNode,
        from: LocalDate,
    ): FeeLetterLine =
        FeeLetterLine(
            serviceKey = line.path(ProposalRules.SERVICE_KEY).asText(),
            entityId = line.path(ProposalRules.ENTITY_ID).asText(data.path(ProposalRules.ENTITY_ID).asText()).takeIf { it.isNotEmpty() },
            periodFrom = from,
            periodTo = dateIn(line, "to"),
            previousFee = money(line.path(PREVIOUS)),
            newFee = money(line.path(ProposalRules.FEE)),
            effectiveFrom = from,
        )

    private fun money(node: JsonNode) = FeeLetterMoney(amount(node).toPlainString(), node.path(CURRENCY).asText())

    private fun amount(node: JsonNode) = BigDecimal(node.path(AMOUNT).asText("0"))

    private const val PREVIOUS = "previousFee"
    private const val CURRENCY = "currency"
    private const val AMOUNT = "amount"
}
