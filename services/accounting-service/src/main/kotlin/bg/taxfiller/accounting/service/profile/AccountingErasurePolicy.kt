package bg.taxfiller.accounting.service.profile

import bg.taxfiller.accounting.repository.ErasureStore
import bg.taxfiller.records.erasure.ErasurePolicy
import bg.taxfiller.records.erasure.ErasureReasons
import bg.taxfiller.records.erasure.ErasureScope
import java.util.UUID

/**
 * V48 (ADR 0007): what stands against deleting the bookkeeping. While the firm is a customer it keeps its clients' books
 * and payroll for as long as [Retention] says, so a client group goes only when that is over for each of its entities. When
 * the firm itself leaves, nothing here stands against it: the duty to keep is the client's and the firm's, not the
 * processor's (Art. 28(3)(g) GDPR `[verify]`), and the data was handed over first.
 */
class AccountingErasurePolicy(
    private val erasure: ErasureStore,
    private val retention: Retention,
) : ErasurePolicy {
    override fun reasonsAgainst(scope: ErasureScope): List<String> {
        val client = scope.clientId ?: return emptyList()
        val entities = erasure.entitiesOf(scope.firmId, client)
        if (entities.isEmpty()) return emptyList()
        if (retention.formerSince(scope.firmId, client) == null) return listOf(ErasureReasons.CLIENT_ACTIVE)
        val running = entities.any { !isOver(scope.firmId, client, it) }
        return if (running) listOf(ErasureReasons.RETENTION_RUNNING) else emptyList()
    }

    private fun isOver(
        firmId: UUID,
        clientId: UUID,
        entityId: UUID,
    ): Boolean {
        val payroll = erasure.countPayroll(firmId, entityId)
        return retention.over(retention.booksUntil(firmId, clientId, entityId)) &&
            (!payroll.any || retention.over(retention.payrollUntil(firmId, clientId, payroll.lastMonth)))
    }
}
