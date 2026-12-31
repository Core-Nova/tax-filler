package bg.taxfiller.billing.service

import bg.taxfiller.billing.repository.OpenMoneyReader
import bg.taxfiller.records.erasure.ErasurePolicy
import bg.taxfiller.records.erasure.ErasureReasons
import bg.taxfiller.records.erasure.ErasureScope
import java.time.Clock
import java.time.LocalDate
import java.time.Month
import java.time.ZoneId

/**
 * V48 (ADR 0007): nothing goes while money is moving. While the firm is a customer its issued invoices are accounting
 * documents it must keep: a client group goes only [invoiceYears] years after the end of the year of its newest invoice
 * (`[verify]`: чл. 12 ЗСч, чл. 38 ДОПК; ten years is the cautious reading). When the firm leaves, that duty stays with the
 * firm, which got its data first.
 */
class BillingErasurePolicy(
    private val money: OpenMoneyReader,
    private val invoiceYears: Long,
    private val zone: ZoneId,
    private val clock: Clock,
) : ErasurePolicy {
    override fun reasonsAgainst(scope: ErasureScope): List<String> =
        buildList {
            if (money.hasPendingRefund(scope.firmId, scope.clientId)) add(ErasureReasons.REFUND_OWED)
            if (money.hasPendingPayment(scope.firmId, scope.clientId)) add(ErasureReasons.PAYMENT_IN_PROGRESS)
            if (invoicesMustStay(scope)) add(ErasureReasons.RETENTION_RUNNING)
        }

    private fun invoicesMustStay(scope: ErasureScope): Boolean {
        val newest = scope.clientId?.let { money.newestInvoice(scope.firmId, it) } ?: return false
        val until = LocalDate.of(newest.year, Month.DECEMBER, LAST_DAY).plusYears(invoiceYears)
        return !clock
            .instant()
            .atZone(zone)
            .toLocalDate()
            .isAfter(until)
    }

    private companion object {
        const val LAST_DAY = 31
    }
}
