package bg.taxfiller.accounting.mapper.vat

import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.vat.ComputedReturn
import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.Finding
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.LedgerRow
import bg.taxfiller.accounting.model.vat.LedgerTotals
import bg.taxfiller.accounting.model.vat.OpenCredit
import bg.taxfiller.accounting.model.vat.PostingProposal
import bg.taxfiller.accounting.model.vat.ProposedRow
import bg.taxfiller.accounting.model.vat.ReadFiles
import bg.taxfiller.accounting.model.vat.ReturnCell
import bg.taxfiller.accounting.model.vat.ReturnFile
import bg.taxfiller.accounting.model.vat.ReturnFiles
import bg.taxfiller.accounting.model.vat.ReturnOutcome
import bg.taxfiller.accounting.model.vat.ViesLine
import bg.taxfiller.contracts.taxengine.VatCell
import bg.taxfiller.contracts.taxengine.VatFiles
import bg.taxfiller.contracts.taxengine.VatFinding
import bg.taxfiller.contracts.taxengine.VatLedgerRow
import bg.taxfiller.contracts.taxengine.VatLedgerTotals
import bg.taxfiller.contracts.taxengine.VatNote
import bg.taxfiller.contracts.taxengine.VatPosting
import bg.taxfiller.contracts.taxengine.VatPostingProposal
import bg.taxfiller.contracts.taxengine.VatReadResult
import bg.taxfiller.contracts.taxengine.VatReturn
import java.math.BigDecimal
import java.time.YearMonth
import java.util.Base64

/**
 * tax-engine's answers as this service's models. A number, a month or a code that cannot be read throws
 * `IllegalArgumentException` (or a date-time one): the caller then treats the engine as not available, never as zero.
 */
internal object VatResultMapper {
    fun computed(answer: VatReturn): ComputedReturn =
        ComputedReturn(
            currency = answer.currency,
            packVersion = answer.packVersion,
            packChecksum = answer.packChecksum,
            blocked = answer.blocked,
            cells = answer.cells.map(::cell),
            sales = totals(answer.sales),
            purchases = totals(answer.purchases),
            viesRequired = answer.vies.required,
            vies =
                answer.vies.rows.map {
                    ViesLine(it.number, it.partnerVatNumber, BigDecimal(it.goods), BigDecimal(it.triangular), BigDecimal(it.services))
                },
            outcome =
                ReturnOutcome(
                    answer.result.outcome.lowercase(),
                    BigDecimal(answer.result.payable),
                    BigDecimal(answer.result.refundRequested),
                    BigDecimal(answer.result.carriedBefore),
                    BigDecimal(answer.result.carriedAfter),
                    answer.result.openCredits
                        .orEmpty()
                        .map { OpenCredit(YearMonth.parse(it.period), BigDecimal(it.amount)) },
                ),
            findings = answer.findings.map(::finding),
            verify = answer.verify.map(::note),
            notChecked = answer.notChecked.map(::note),
        )

    fun files(answer: VatFiles): ReturnFiles =
        ReturnFiles(
            answer.packVersion,
            answer.packChecksum,
            answer.files.map { ReturnFile(it.name, it.records, it.sha256, Base64.getDecoder().decode(it.contentBase64)) },
        )

    fun read(answer: VatReadResult): ReadFiles =
        ReadFiles(
            month = answer.period?.let(YearMonth::parse),
            currency = answer.currency,
            vatNumber = answer.vatNumber,
            rows =
                answer.sales.map { LedgerRow(it.number, it.ref, fields(it, Ledger.SALES)) } +
                    answer.purchases.map { LedgerRow(it.number, it.ref, fields(it, Ledger.PURCHASES)) },
            declaredCells = amounts(answer.declaredCells),
            findings = answer.findings.map(::finding),
        )

    fun proposal(answer: VatPostingProposal): PostingProposal =
        PostingProposal(
            currency = answer.currency,
            packVersion = answer.packVersion,
            rows = answer.postings.map(::proposed),
            protocolRequired = answer.protocolRequired,
            needsPerson = answer.needsPerson,
            personReasons = answer.personReasons.map(::note),
        )

    private fun proposed(posting: VatPosting): ProposedRow =
        ProposedRow(
            fields = fields(posting.row, requireNotNull(Ledger.ofEngine(posting.ledger)) { "unknown ledger" }),
            month = posting.period?.let(YearMonth::parse),
            reasons = posting.reasons.map(::text),
            legalRefs = posting.legalRefs,
            verify = posting.verify,
        )

    private fun fields(
        row: VatLedgerRow,
        ledger: Ledger,
    ): EntryFields =
        EntryFields(
            ledger = ledger,
            documentType = row.documentType,
            documentNumber = row.documentNumber,
            documentDate = row.documentDate,
            taxEventDate = row.taxEventDate,
            branch = row.branch,
            partnerId = row.partnerId,
            partnerName = row.partnerName,
            subject = row.subject,
            operationKind = row.operationKind,
            expenseKind = row.expenseKind,
            amounts = amounts(row.amounts),
        )

    private fun cell(cell: VatCell): ReturnCell =
        ReturnCell(cell.cell, text(cell.name), BigDecimal(cell.amount), cell.entered, text(cell.explanation), cell.verify)

    private fun totals(totals: VatLedgerTotals): LedgerTotals = LedgerTotals(totals.rows, amounts(totals.columns))

    private fun finding(finding: VatFinding): Finding =
        Finding(
            code = finding.code,
            severity = Severity.valueOf(finding.severity),
            ledger = Ledger.ofEngine(finding.ledger)?.key,
            row = finding.row,
            entryId = finding.rowRef,
            column = finding.column,
            cell = finding.cell,
            file = finding.file,
            text = text(finding.text),
            legalRef = finding.legalRef,
        )

    private fun note(note: VatNote): EngineNote = EngineNote(note.key, text(note.text))

    private fun text(text: Map<String, String>): BgEn = BgEn(text["bg"].orEmpty(), text["en"].orEmpty())

    private fun amounts(amounts: Map<String, String>): Map<String, BigDecimal> = amounts.mapValues { (_, amount) -> BigDecimal(amount) }
}
