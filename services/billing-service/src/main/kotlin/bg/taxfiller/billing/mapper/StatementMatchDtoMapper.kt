package bg.taxfiller.billing.mapper

import bg.taxfiller.billing.dto.MoneyData
import bg.taxfiller.billing.dto.StatementImportData
import bg.taxfiller.billing.dto.StatementImportList
import bg.taxfiller.billing.dto.StatementMatchData
import bg.taxfiller.billing.dto.StatementMatchList
import bg.taxfiller.billing.model.InvoiceMath
import bg.taxfiller.billing.model.StatementImport
import bg.taxfiller.billing.model.StatementMatch

/** Statement matching models to the contract's shapes (AF41c). Pure. */
class StatementMatchDtoMapper {
    fun imports(items: List<StatementImport>): StatementImportList = StatementImportList(items.map(::import))

    fun matches(items: List<StatementMatch>): StatementMatchList = StatementMatchList(items.map(::match))

    fun match(match: StatementMatch): StatementMatchData =
        StatementMatchData(
            id = match.id,
            documentId = match.documentId,
            statement = match.statementNo,
            entry = match.entryNo,
            amount = MoneyData(InvoiceMath.text(match.amount), match.currency),
            bookedOn = match.bookedOn,
            status = match.status,
            basis = match.basis,
            invoiceId = match.invoiceId,
            candidates = match.candidates,
            decidedBy = match.decidedBy,
            decidedAt = match.decidedAt,
            createdAt = match.createdAt,
        )

    private fun import(import: StatementImport): StatementImportData =
        StatementImportData(
            documentId = import.documentId,
            clientId = import.clientId,
            format = import.format,
            transactionCount = import.transactionCount,
            status = import.status,
            receivedAt = import.receivedAt,
            proposedAt = import.proposedAt,
            proposedBy = import.proposedBy,
        )
}
