package bg.taxfiller.engine.mapper

import bg.taxfiller.engine.dto.VatCellItem
import bg.taxfiller.engine.dto.VatCodeItem
import bg.taxfiller.engine.dto.VatColumnItem
import bg.taxfiller.engine.dto.VatDocumentTypeItem
import bg.taxfiller.engine.dto.VatLayoutResponse
import bg.taxfiller.engine.dto.VatOperationKindItem
import bg.taxfiller.engine.dto.VatProposalResponse
import bg.taxfiller.engine.dto.VatRateItem
import bg.taxfiller.engine.dto.VatReadResponse
import bg.taxfiller.engine.dto.VatReturnResponse
import bg.taxfiller.engine.dto.VatRuleItem
import bg.taxfiller.engine.model.PackNote
import bg.taxfiller.engine.model.VatComputed
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatProposal
import bg.taxfiller.engine.model.VatRead
import bg.taxfiller.engine.rules.vat.VatCodeDef
import bg.taxfiller.engine.rules.vat.VatPack

/** From the VAT rules and results to the shapes of the contract (TX10). */
object VatMapper {
    fun vatReturn(
        period: String,
        version: String,
        checksum: String,
        pack: VatPack,
        computed: VatComputed,
    ): VatReturnResponse =
        VatReturnResponse(
            period = period,
            currency = pack.main.currency,
            packVersion = version,
            packChecksum = checksum,
            blocked = computed.blocked,
            cells = computed.cells,
            sales = computed.salesTotals,
            purchases = computed.purchaseTotals,
            vies = computed.vies,
            result = computed.result,
            findings = computed.findings,
            verify = notes(pack, computed),
            notChecked = pack.main.notChecked,
        )

    /** The unconfirmed rules this month really used. */
    private fun notes(
        pack: VatPack,
        computed: VatComputed,
    ): List<PackNote> {
        val types = (computed.sales + computed.purchases).map { it.documentType }.toSet()
        return pack.main.verify
            .filter { n -> (n.cell == null || computed.cell(n.cell).signum() != 0) && (n.documentType == null || n.documentType in types) }
            .map { PackNote(it.key, it.text) }
    }

    fun read(
        pack: VatPack,
        read: VatRead,
    ): VatReadResponse =
        VatReadResponse(
            period = read.period,
            currency =
                pack.main.earlier
                    .takeIf { e -> read.period != null && read.period <= e.until }
                    ?.currency ?: pack.main.currency,
            vatNumber = read.vatNumber,
            registrantName = read.registrantName,
            declarantName = read.declarantName,
            sales = read.sales,
            purchases = read.purchases,
            vies = read.vies,
            callOff = read.callOff,
            declaredCells = read.declaredCells,
            findings = read.findings,
        )

    fun proposal(
        version: String,
        checksum: String,
        pack: VatPack,
        proposal: VatProposal,
    ): VatProposalResponse =
        VatProposalResponse(
            currency = pack.main.currency,
            packVersion = version,
            packChecksum = checksum,
            postings = proposal.postings,
            protocolRequired = proposal.protocolRequired,
            needsPerson = proposal.personReasons.isNotEmpty(),
            personReasons = proposal.personReasons,
        )

    fun layout(
        taxYear: Int,
        version: String,
        checksum: String,
        pack: VatPack,
    ): VatLayoutResponse {
        val main = pack.main
        return VatLayoutResponse(
            taxYear = taxYear,
            currency = main.currency,
            packVersion = version,
            packChecksum = checksum,
            firstPeriod = main.firstPeriod,
            lastPeriod = main.lastPeriod,
            sales = columns(pack, VatLedgerName.SALES),
            purchases = columns(pack, VatLedgerName.PURCHASES),
            documentTypes =
                main.documentTypes.map {
                    VatDocumentTypeItem(
                        it.code,
                        it.name,
                        it.ledgers,
                        it.returnLedgers,
                        it.until,
                        it.verify,
                    )
                },
            operationKinds = main.operationKinds.map { VatOperationKindItem(it.code, it.name, it.ledgers, it.until, it.verify) },
            cells = pack.returnDef.cells.map { VatCellItem(it.cell, it.field, it.name, it.entered, it.explanation, it.verify) },
            rates = main.rates.map { VatRateItem(it.rate.toPlainString(), it.name, it.legalRef) },
            registrationKinds = main.registrationKinds.map { VatCodeItem(it.code, it.name, false) },
            expenseKinds = codes(main.expenseKinds),
            noVatReasons = codes(main.noVatReasons),
            rules = pack.rules.map { VatRuleItem(it.code, it.severity, it.text, it.legalRef) },
            verify = main.verify.map { PackNote(it.key, it.text) },
        )
    }

    private fun columns(
        pack: VatPack,
        ledger: VatLedgerName,
    ): List<VatColumnItem> =
        pack.ledger(ledger).columns.map {
            VatColumnItem(it.column, it.field, it.name, it.amount, it.cell, it.inTotalOf, it.verify)
        }

    private fun codes(defs: List<VatCodeDef>): List<VatCodeItem> = defs.map { VatCodeItem(it.code, it.name, it.verify) }
}
