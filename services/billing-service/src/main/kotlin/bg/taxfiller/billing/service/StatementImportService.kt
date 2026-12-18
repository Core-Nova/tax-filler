package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.StatementImport
import bg.taxfiller.billing.model.StatementImportedEvent
import bg.taxfiller.billing.model.StatementMatching
import bg.taxfiller.billing.repository.ConsumedEvents
import bg.taxfiller.billing.repository.StatementImportStore
import bg.taxfiller.billing.repository.StatementMatchingSettingsStore
import java.time.Clock
import java.util.UUID

/** The stores the import side of statement matching works with. */
data class StatementImportStores(
    val settings: StatementMatchingSettingsStore,
    val imports: StatementImportStore,
    val consumed: ConsumedEvents,
)

/**
 * The firm's own imported bank statements (AF41c): which client group holds them (the settings) and the record of each
 * `document.statement_imported` of that group. The event is taken once per firm and event id (the inbox), and a file
 * once (its id is the key), only while `firm.billing` and `billing.statement_matching` are on for the firm. A statement
 * of another client group is a client's, not the firm's: it is taken and left alone. Nothing of the statement itself
 * arrives here; the lines are read when a partner asks for proposals ([StatementMatchService]).
 */
class StatementImportService(
    private val flags: FeatureFlags,
    private val stores: StatementImportStores,
    private val transactions: FirmTransactions,
    private val clock: Clock,
) {
    fun imported(event: StatementImportedEvent) {
        val firm = event.firmId.toString()
        if (!flags.enabled(FeatureFlags.BILLING, firm, emptySet())) return
        if (!flags.enabled(FeatureFlags.STATEMENT_MATCHING, firm, emptySet())) return
        transactions.inFirm(event.firmId) {
            val now = clock.instant()
            if (stores.consumed.firstTime(event.firmId, event.eventId, StatementMatching.SUBJECT, now) &&
                stores.settings.ownClientId(event.firmId) == event.clientId
            ) {
                val import =
                    StatementImport(
                        event.firmId,
                        event.documentId,
                        event.clientId,
                        event.format,
                        event.transactionCount,
                        StatementMatching.PENDING,
                        now,
                    )
                stores.imports.insert(import)
            }
        }
    }

    /** The client group that holds the firm's own statements, or null. */
    fun ownClientId(caller: Caller): UUID? = transactions.inFirm(caller.firmId) { stores.settings.ownClientId(caller.firmId) }

    fun changeOwnClientId(
        caller: Caller,
        ownClientId: UUID?,
    ): UUID? =
        transactions.inFirm(caller.firmId) {
            stores.settings.save(caller.firmId, ownClientId, caller.actorId, clock.instant())
            ownClientId
        }

    /** The firm's imports, newest first, at most [LIMIT]. */
    fun list(
        caller: Caller,
        status: String?,
    ): List<StatementImport> = transactions.inFirm(caller.firmId) { stores.imports.list(caller.firmId, status, LIMIT) }

    companion object {
        const val LIMIT = 100
    }
}
