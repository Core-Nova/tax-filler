package bg.taxfiller.common

import java.sql.SQLException

/**
 * V48 (ADR 0007): the database refused to write a row of a firm or client group that was deleted. The trigger
 * `refuse_erased_scope` (libs/records `ErasureSchema`) raises [SQL_STATE]; an event consumer drops such an event, an HTTP
 * request is answered as for a record that does not exist. Looked for in the whole cause chain: frameworks wrap it.
 */
object ErasedScope {
    const val SQL_STATE = "TFERA"
    private const val MAX_DEPTH = 16

    fun causes(error: Throwable): Boolean =
        generateSequence(error) { it.cause }.take(MAX_DEPTH).any { it is SQLException && it.sqlState == SQL_STATE }
}
