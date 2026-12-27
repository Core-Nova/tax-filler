package bg.taxfiller.accounting.model.vat

import bg.taxfiller.accounting.model.ListQuery
import java.util.UUID

/** Which entries a list shows, beside the common filters. */
data class EntryQuery(
    val common: ListQuery,
    val period: UUID? = null,
    val ledger: Ledger? = null,
    val source: String? = null,
    /** Part of a document number, a partner's name or identifier. */
    val text: String? = null,
    val duplicatesOnly: Boolean = false,
)
