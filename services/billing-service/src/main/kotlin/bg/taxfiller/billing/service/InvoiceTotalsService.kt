package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.BillingPermissions
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.InvoiceTotal
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.repository.InvoiceTotalsReader
import java.util.UUID

/**
 * `GET /v1/invoice-totals` (`invoice.read`): the totals of the named non-draft invoices and credit notes of the
 * caller's firm, each with its own currency (never converted or added). An invoice that does not exist, is a draft or
 * belongs to a restricted client the caller is not assigned to (unless their role holds `client.restricted.read`) is
 * left out. At most [MAX_IDS] ids per request (400 `too_many` on `ids`).
 */
class InvoiceTotalsService(
    private val reader: InvoiceTotalsReader,
    private val transactions: FirmTransactions,
) {
    fun totals(
        caller: Caller,
        ids: List<UUID>,
    ): List<InvoiceTotal> {
        if (ids.size > MAX_IDS) throw ValidationFailedException("ids", "too_many")
        if (ids.isEmpty()) return emptyList()
        val seeRestricted = caller.may(BillingPermissions.CLIENT_RESTRICTED_READ)
        return transactions.inFirm(caller.firmId) { reader.totals(caller.firmId, ids.distinct(), caller.sub, seeRestricted) }
    }

    companion object {
        const val MAX_IDS = 200
    }
}
