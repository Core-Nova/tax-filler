package bg.taxfiller.accounting.mapper.books

import bg.taxfiller.accounting.dto.books.BankMatchData
import bg.taxfiller.accounting.dto.books.BankMovementData
import bg.taxfiller.accounting.dto.books.BankMovementInput
import bg.taxfiller.accounting.dto.books.BankMovementView
import bg.taxfiller.accounting.dto.books.BankStatementImport
import bg.taxfiller.accounting.dto.books.MatchAccept
import bg.taxfiller.accounting.dto.books.MatchSuggestionData
import bg.taxfiller.accounting.dto.books.MatchSuggestionList
import bg.taxfiller.accounting.dto.books.OpenItemData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.books.BankMatch
import bg.taxfiller.accounting.model.books.BankMovement
import bg.taxfiller.accounting.model.books.BookTexts
import bg.taxfiller.accounting.model.books.LineRef
import bg.taxfiller.accounting.model.books.MatchPart
import bg.taxfiller.accounting.model.books.MatchSuggestion
import bg.taxfiller.accounting.model.books.MovementView
import bg.taxfiller.accounting.model.books.OpenItem
import bg.taxfiller.records.RecordEnvelope

/** Bank movements, their matches and open items, model and wire. */
class BankDtoMapper(
    private val requests: RequestMapper,
    private val texts: BookTexts,
) {
    fun movements(body: BankStatementImport): List<BankMovement> = body.movements.map { movement(body, it) }

    private fun movement(
        body: BankStatementImport,
        input: BankMovementInput,
    ) = BankMovement(
        accountId = body.accountId!!,
        statementId = body.statementId!!,
        position = input.position!!,
        bookingDate = input.bookingDate!!,
        valueDate = input.valueDate,
        amount = input.amount!!,
        currency = input.currency!!,
        bookAmount = input.bookAmount,
        counterpartyName = input.counterpartyName,
        counterpartyIban = input.counterpartyIban,
        reference = input.reference,
        entryKey = input.entryKey,
    )

    fun parts(body: MatchAccept): List<MatchPart> = body.items.map { MatchPart(LineRef(it.entryId!!, it.lineNo!!), it.amount!!) }

    fun movement(view: RecordView<BankMovement>): RecordEnvelope<BankMovementData> {
        val record = view.record
        val movement = record.data
        return requests.envelope(
            view,
            BankMovementData(
                entityId = record.entityId,
                clientId = record.clientId,
                accountId = movement.accountId,
                statementId = movement.statementId,
                position = movement.position,
                bookingDate = movement.bookingDate,
                valueDate = movement.valueDate,
                amount = movement.amount,
                currency = movement.currency,
                bookAmount = movement.bookAmount,
                counterpartyName = movement.counterpartyName,
                counterpartyIban = movement.counterpartyIban,
                reference = movement.reference,
                entryKey = movement.entryKey,
            ),
        )
    }

    fun view(view: MovementView): BankMovementView =
        BankMovementView(movement(view.record), view.matches.map(::match), view.left, view.seenBefore)

    private fun match(match: BankMatch) =
        BankMatchData(
            match.id,
            match.entryId,
            match.amount,
            match.score,
            match.reasons.map(texts::matching),
            match.matchedBy,
            match.matchedAt,
        )

    fun suggestions(list: List<MatchSuggestion>): MatchSuggestionList =
        MatchSuggestionList(
            list.map { MatchSuggestionData(item(it.item, null, null), it.amount, it.score, it.reasons.map(texts::matching)) },
        )

    fun item(
        item: OpenItem,
        days: Long?,
        band: String?,
    ): OpenItemData =
        OpenItemData(
            entryId = item.ref.entryId,
            lineNo = item.ref.lineNo,
            accountId = item.accountId,
            accountCode = item.accountCode,
            partnerId = item.partnerId,
            partnerName = item.partnerName,
            documentNumber = item.documentNumber,
            date = item.date,
            dueOn = item.dueOn,
            amount = item.amount,
            remaining = item.remaining,
            days = days,
            band = band,
        )
}
