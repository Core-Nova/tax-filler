package bg.taxfiller.accounting.model

import java.util.UUID

/** The active firm (`ws`) of the request being served, for code that runs before the handler (the record loader). */
fun interface ActiveFirmSource {
    fun current(): UUID?
}

/** The bearer token of the request being served, forwarded to practice-service and tax-engine; null outside a request. */
fun interface BearerTokenSource {
    fun current(): String?
}

/** Feature flags read through the shared flag client (libs/flags). [firmId] is the targeting key, [roles] the firm roles. */
fun interface FeatureFlags {
    fun enabled(
        key: String,
        firmId: String?,
        roles: Set<String>,
    ): Boolean

    companion object {
        /** The flag the whole service sits behind; off, every `/v1` route answers 404. */
        const val ACCOUNTING = "firm.accounting"

        /** Payroll (`/v1/payroll`); needs [ACCOUNTING]. */
        const val PAYROLL = "firm.payroll"

        /** Double entry (`/v1/books`); needs [ACCOUNTING]. */
        const val BOOKKEEPING = "firm.bookkeeping"

        /** The yearly company tax (`/v1/corporate`); needs [ACCOUNTING]. */
        const val CORPORATE = "firm.corporate_tax"
    }
}

/** What practice-service says about a client entity: its client group and how its register names it. */
data class EntityFacts(
    val entityId: UUID,
    val clientId: UUID,
    val name: String,
    val registerId: String?,
)

/**
 * The entities of the firm's clients, owned by practice-service. Null when it holds no such entity or the caller may not
 * see it. Throws [PracticeUnavailableException] when it cannot be asked.
 */
fun interface EntityDirectory {
    fun find(entityId: UUID): EntityFacts?
}

/** What this service counts (Micrometer in production): codes only, never an id or an amount. */
interface AccountingMetrics {
    /** Ledger entries made, by where they came from. */
    fun entriesCreated(
        source: String,
        count: Int,
    )

    /** A VAT month moved to [status]. */
    fun periodMoved(status: String)

    /** A payroll month moved to [status]. */
    fun payrollMoved(status: String)

    /** Journal entries posted, by where they came from. */
    fun journalPosted(source: String)

    /** A month or a year of the books ([kind]) moved to [status]. */
    fun booksMoved(
        kind: String,
        status: String,
    )

    /** A company's tax year moved to [status]. */
    fun corporateMoved(status: String)

    /** One call to tax-engine: [operation] and how it ended (`ok`, `blocked`, `refused`, `unavailable`). */
    fun engineCall(
        operation: String,
        outcome: String,
    )
}
