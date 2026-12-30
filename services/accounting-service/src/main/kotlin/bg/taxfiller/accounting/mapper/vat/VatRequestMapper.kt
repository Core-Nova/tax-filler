package bg.taxfiller.accounting.mapper.vat

import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.LedgerRow
import bg.taxfiller.accounting.model.vat.PostingRequest
import bg.taxfiller.accounting.model.vat.Registrant
import bg.taxfiller.accounting.model.vat.ReturnRequest
import bg.taxfiller.contracts.taxengine.VatBranch
import bg.taxfiller.contracts.taxengine.VatDeclarant
import bg.taxfiller.contracts.taxengine.VatEarlierDocument
import bg.taxfiller.contracts.taxengine.VatLedgerRow
import bg.taxfiller.contracts.taxengine.VatOpenCredit
import bg.taxfiller.contracts.taxengine.VatPartner
import bg.taxfiller.contracts.taxengine.VatPostingLine
import bg.taxfiller.contracts.taxengine.VatPostingRequest
import bg.taxfiller.contracts.taxengine.VatRegistrant
import bg.taxfiller.contracts.taxengine.VatReturnInput
import bg.taxfiller.contracts.taxengine.VatReturnOptions
import java.math.BigDecimal

/** This service's months and documents as tax-engine's contract takes them; amounts as decimal strings. */
internal object VatRequestMapper {
    fun input(request: ReturnRequest): VatReturnInput =
        VatReturnInput(
            period = request.month.toString(),
            asOf = request.today,
            registrant = registrant(request.registrant),
            sales = rows(request.rows, Ledger.SALES),
            purchases = rows(request.rows, Ledger.PURCHASES),
            options =
                VatReturnOptions(
                    carriedCredit = request.carriedCredit.toPlainString(),
                    openCredits = request.openCredits.map { VatOpenCredit(it.month.toString(), it.amount.toPlainString()) },
                    enteredCells = plain(request.enteredCells),
                    alreadyFiled = request.alreadyFiled,
                ),
            earlierDocuments =
                request.earlierDocuments.map {
                    VatEarlierDocument(it.ledger.engineName, it.documentType, it.documentNumber, it.partnerId)
                },
        )

    fun posting(request: PostingRequest): VatPostingRequest =
        VatPostingRequest(
            kind = request.kind,
            side = request.side,
            documentNumber = request.documentNumber,
            documentDate = request.documentDate,
            taxEventDate = request.taxEventDate,
            partner = with(request.partner) { VatPartner(country, vatNumber, identifier, name) },
            subject = request.subject,
            supply = request.supply,
            privateUse = request.privateUse,
            operationKind = request.operationKind,
            credit = request.credit,
            expenseKind = request.expenseKind,
            lines = request.lines.map { VatPostingLine(it.rate, it.base.toPlainString(), it.vat?.toPlainString(), it.noVatReason) },
            protocolNumber = request.protocolNumber,
            protocolDate = request.protocolDate,
        )

    private fun registrant(value: Registrant): VatRegistrant =
        VatRegistrant(
            vatNumber = value.vatNumber,
            identifier = value.identifier,
            name = value.name,
            address = value.address,
            declarant =
                value.declarant?.let {
                    VatDeclarant(it.name, it.identifier, it.capacity.uppercase(), it.town, it.postCode, it.address)
                },
            // left out when the profile names none: a list would make every row of a branch a finding
            branches = value.branches.map { VatBranch(it.number, it.name) }.ifEmpty { null },
            coefficient = value.coefficient?.toPlainString(),
            registrationKind = value.registrationKind,
            registeredFrom = value.registeredFrom,
            registeredTo = value.registeredTo,
            cashAccounting = value.cashAccounting,
        )

    private fun rows(
        rows: List<LedgerRow>,
        ledger: Ledger,
    ): List<VatLedgerRow> = rows.filter { it.fields.ledger == ledger }.map { row(it.number, it.ref, it.fields) }

    private fun row(
        number: Int,
        ref: String?,
        fields: EntryFields,
    ): VatLedgerRow =
        VatLedgerRow(
            number = number,
            ref = ref,
            branch = fields.branch,
            documentType = fields.documentType,
            documentNumber = fields.documentNumber,
            documentDate = fields.documentDate,
            partnerId = fields.partnerId,
            partnerName = fields.partnerName,
            subject = fields.subject,
            operationKind = fields.operationKind,
            amounts = plain(fields.amounts),
            taxEventDate = fields.taxEventDate,
            expenseKind = fields.expenseKind,
        )

    private fun plain(amounts: Map<String, BigDecimal>): Map<String, String> = amounts.mapValues { (_, amount) -> amount.toPlainString() }
}
