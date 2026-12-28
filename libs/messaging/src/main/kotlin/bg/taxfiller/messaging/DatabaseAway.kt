package bg.taxfiller.messaging

import java.sql.SQLException
import java.sql.SQLNonTransientConnectionException
import java.sql.SQLTransientConnectionException

/**
 * Tells "the service's database is away" from "this event cannot be handled". Away is: no connection could be had (the
 * pool timed out, the server refused) or an open one was cut by the server going down (SQLSTATE class 08, `57P01` to
 * `57P03`, `53300` too many connections). Looked for in the whole cause chain: frameworks wrap it.
 */
internal object DatabaseAway {
    private const val MAX_DEPTH = 16
    private val STATES = setOf("57P01", "57P02", "57P03", "53300")

    fun causes(error: Throwable): Boolean = generateSequence(error) { it.cause }.take(MAX_DEPTH).any(::isAway)

    private fun isAway(error: Throwable): Boolean =
        when (error) {
            is SQLTransientConnectionException, is SQLNonTransientConnectionException -> true
            is SQLException -> error.sqlState?.let { it.startsWith("08") || it in STATES } ?: false
            else -> false
        }
}
