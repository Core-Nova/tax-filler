package bg.taxfiller.records

import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.authz.FirmContext
import bg.taxfiller.web.authz.FirmFacts
import org.springframework.transaction.support.TransactionOperations
import java.util.UUID

/**
 * [facts] (usually the [AccessProjection]) read in a transaction bound to the decision's firm. The projection tables
 * are under forced row-level security, and the permission guard decides before the handler opens a transaction, so
 * without the binding the projection would see no rows and nobody would ever be refused. Inside a transaction that is
 * already bound (a service deciding on a record it loaded) it joins it and binds the same firm again.
 */
class FirmScopedFacts(
    private val facts: FirmFacts,
    private val scope: FirmScope,
    private val tx: TransactionOperations,
) : FirmFacts {
    override fun of(
        subject: Subject,
        resource: Resource,
    ): FirmContext {
        val firm = resource.firm?.let { runCatching { UUID.fromString(it) }.getOrNull() } ?: return FirmContext()
        return tx.execute {
            scope.bind(firm)
            facts.of(subject, resource)
        } ?: FirmContext()
    }
}
