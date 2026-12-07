package bg.taxfiller.practice.service

import bg.taxfiller.records.FirmScope
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID

/**
 * Every transaction of this service starts here: it binds the firm for row-level security first
 * ([FirmScope.bind]), so a query that forgot its `firm_id` filter still sees one firm only.
 */
class FirmTransactions(
    private val tx: TransactionTemplate,
    private val scope: FirmScope,
) {
    @Suppress("UNCHECKED_CAST")
    fun <T> inFirm(
        firmId: UUID,
        work: () -> T,
    ): T =
        tx.execute {
            scope.bind(firmId)
            work()
        } as T
}
