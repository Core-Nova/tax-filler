package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.FeeLetterData
import bg.taxfiller.practice.dto.FeeLetterLineData
import bg.taxfiller.practice.dto.MoneyData
import bg.taxfiller.practice.model.FeeLetter
import bg.taxfiller.practice.model.FeeLetterLine
import bg.taxfiller.practice.model.FeeLetterMoney

/** [FeeLetter] to what the firm and the portal read: no firm id, no internal fields. */
class FeeLetterMapper {
    fun map(letter: FeeLetter): FeeLetterData =
        FeeLetterData(
            id = letter.id,
            clientId = letter.clientId,
            proposalId = letter.proposalId,
            status = letter.status,
            lines = letter.lines.map(::line),
            createdAt = letter.createdAt,
            sentAt = letter.sentAt,
        )

    private fun line(line: FeeLetterLine) =
        FeeLetterLineData(
            serviceKey = line.serviceKey,
            entityId = line.entityId,
            periodFrom = line.periodFrom,
            periodTo = line.periodTo,
            previousFee = money(line.previousFee),
            newFee = money(line.newFee),
            effectiveFrom = line.effectiveFrom,
        )

    private fun money(money: FeeLetterMoney) = MoneyData(money.amount, money.currency)
}
