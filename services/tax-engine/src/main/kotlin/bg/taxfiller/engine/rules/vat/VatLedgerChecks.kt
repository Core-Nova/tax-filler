package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatFinding
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerRow
import java.math.BigInteger
import java.time.LocalDate

/** Checks that compare the rows of a ledger: serial numbers, branches, duplicates and the own number series. */
internal class VatSeriesCheck : VatCheck {
    override fun check(checked: VatChecked): List<VatFinding> {
        val month = checked.month
        return VatLedgerName.entries.flatMap { serial(month, it) + branches(month, it) } + duplicates(month) + invoiceNumbers(month)
    }

    private fun serial(
        month: VatMonth,
        ledger: VatLedgerName,
    ): List<VatFinding> =
        month
            .rows(ledger)
            .filterIndexed { i, row -> row.number != i + 1 }
            .mapNotNull { VatRowPlace(month, ledger, it).finding(VatRules.ROW_SERIAL, true, VatRowStructureCheck.SERIAL) }

    private fun branches(
        month: VatMonth,
        ledger: VatLedgerName,
    ): List<VatFinding> =
        month
            .rows(ledger)
            .zipWithNext()
            .filter { (before, row) -> (row.branch ?: 0) < (before.branch ?: 0) }
            .mapNotNull { (_, row) ->
                VatRowPlace(month, ledger, row).finding(VatRules.ROW_BRANCH_ORDER, true, VatRowStructureCheck.BRANCH)
            }

    /** The same document of the same supplier twice, here or in an earlier month; a cancelling row is not a duplicate. */
    private fun duplicates(month: VatMonth): List<VatFinding> {
        val seen =
            month.input.earlierDocuments
                .filter { it.ledger == VatLedgerName.PURCHASES }
                .map { key(it.partnerId, it.documentType, it.documentNumber) }
                .toMutableSet()
        val anonymous = month.pack.main.partnerIds.anonymous
        return month
            .rows(VatLedgerName.PURCHASES)
            .filter { !it.partnerId.isNullOrBlank() && it.partnerId != anonymous }
            .map { VatRowPlace(month, VatLedgerName.PURCHASES, it) }
            .filterNot { it.cancels() }
            .filterNot { seen.add(key(it.row.partnerId, it.row.documentType, it.row.documentNumber)) }
            .mapNotNull { it.finding(VatRules.ROW_DUPLICATE, true, VatRowStructureCheck.NUMBER) }
    }

    private fun key(
        partner: String?,
        type: String,
        number: String,
    ): String = listOf(partner.orEmpty().filterNot(Char::isWhitespace).uppercase(), type, number.trim().uppercase()).joinToString("|")

    /** Own invoices and notes: the shape of the number, no duplicate, no gap (a jump of [MAX_GAP] or more is another series). */
    private fun invoiceNumbers(month: VatMonth): List<VatFinding> {
        val own =
            month
                .rows(VatLedgerName.SALES)
                .map { VatRowPlace(month, VatLedgerName.SALES, it) }
                .filter { it.type?.isInvoice() == true && !it.cancels() }
        val pattern = month.pack.main.partnerIds.invoiceNumberPattern
        val (shaped, other) = own.partition { pattern.matches(it.row.documentNumber.trim()) }
        val earlier =
            month.input.earlierDocuments
                .filter { it.ledger == VatLedgerName.SALES && month.pack.documentType(it.documentType)?.isInvoice() == true }
                .map { it.documentNumber.trim() }
                .filter(pattern::matches)
                .map(::BigInteger)
        val taken = earlier.toSortedSet()
        val broken =
            shaped.sortedBy { BigInteger(it.row.documentNumber.trim()) }.filter { at ->
                val number = BigInteger(at.row.documentNumber.trim())
                val before = taken.headSet(number).lastOrNull()
                val gap = before != null && number - before > BigInteger.ONE && number - before < MAX_GAP
                !taken.add(number) || gap
            }
        return (other + broken).mapNotNull { it.finding(VatRules.ROW_INVOICE_NUMBER, true, VatRowStructureCheck.NUMBER) }
    }

    private companion object {
        /** Ours: branches keep their own ranges, so a bigger jump is not a gap. */
        val MAX_GAP: BigInteger = BigInteger.valueOf(100)
    }
}

/** Reverse charge (a protocol stands in both ledgers, a foreign invoice has one) and the time for issuing a document. */
internal class VatProtocolCheck : VatCheck {
    override fun check(checked: VatChecked): List<VatFinding> {
        val month = checked.month
        val acquired = month.pack.reverseChargeColumns()
        val sales = month.rows(VatLedgerName.SALES).map { VatRowPlace(month, VatLedgerName.SALES, it) }
        val protocols =
            month
                .rows(VatLedgerName.PURCHASES)
                .filter { month.pack.documentType(it.documentType)?.role == VatDocumentRole.PROTOCOL }
                .map { it.documentNumber.trim() to it.documentDate }
                .toSet()
        val single =
            sales
                .filter { !month.purchasesLeftOut && it.type?.role == VatDocumentRole.PROTOCOL && it.row.hasAny(acquired) }
                .filterNot { (it.row.documentNumber.trim() to it.row.documentDate) in protocols }
                .mapNotNull { it.finding(VatRules.REVERSE_BOTH_LEDGERS, true, VatRowStructureCheck.NUMBER) }
        val missing =
            month.rows(VatLedgerName.PURCHASES).mapNotNull {
                VatRowPlace(
                    month,
                    VatLedgerName.PURCHASES,
                    it,
                ).run { finding(VatRules.REVERSE_MISSING, foreignInvoice(this), VatRowStructureCheck.TYPE) }
            }
        return single + missing + sales.mapNotNull { it.finding(VatRules.DOC_ISSUE_TIME, late(it), VatRowStructureCheck.DATE) }
    }

    /** An invoice with a member state's VAT number in the purchase ledger, unless we are a triangular middle party. */
    private fun foreignInvoice(at: VatRowPlace): Boolean {
        val id =
            at.row.partnerId
                .orEmpty()
                .trim()
        val foreign =
            at.pack.main.memberStates
                .any { id.startsWith(it.prefix) }
        return foreign && at.type?.role == VatDocumentRole.INVOICE && at.row.hasAny(at.pack.creditColumns() + at.pack.noCreditColumns())
    }

    private fun late(at: VatRowPlace): Boolean {
        val event = at.row.taxEventDate ?: return false
        val issued = at.row.documentDate ?: return false
        val days = at.pack.main.issueDays
        val vies = at.pack.returnDef.vies
        return when {
            at.type?.role == VatDocumentRole.PROTOCOL ->
                issued >
                    intraCommunityDue(event, at.row, at.pack.reverseChargeColumns().first()).plusDays(days.protocol)
            at.type?.isInvoice() != true || at.type.sign != null -> false
            at.row.hasAny(listOf(vies.goods, vies.triangular)) -> issued > fifteenthAfter(event)
            else -> issued > event.plusDays(days.invoice)
        }
    }

    private fun intraCommunityDue(
        event: LocalDate,
        row: VatLedgerRow,
        acquisitionColumn: String,
    ): LocalDate = if (row.amount(acquisitionColumn).isZero()) event else fifteenthAfter(event)
}

/** The 15th of the month after [event]: when the tax of an intra-Community supply is due at the latest (ЗДДС чл. 51, чл. 63). */
internal fun fifteenthAfter(event: LocalDate): LocalDate = event.plusMonths(1).withDayOfMonth(15)

/** The base columns of a reverse charge in the sales ledger, the acquisitions first: the pack's posting rules with a protocol. */
internal fun VatPack.reverseChargeColumns(): List<String> =
    postings.rules
        .filter { it.protocol }
        .sortedByDescending { it.period == VatPostingPeriod.INTRA_COMMUNITY }
        .flatMap { it.rows }
        .filter { it.ledger == VatLedgerName.SALES }
        .flatMap { r -> r.amounts.filterValues { it == VatAmountSource.BASE }.keys }
        .distinct()

private fun VatPack.noCreditColumns(): List<String> = postings.credit.values.mapNotNull { it.together }
