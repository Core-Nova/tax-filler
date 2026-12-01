package bg.taxfiller.filing.model

import java.util.UUID

/**
 * A requested status change: the case, the status asked for ([target], unparsed), the client's [note] when sending a
 * return back (PV11) and the version the caller saw (`If-Match`, null skips the check).
 */
data class StatusChange(
    val caseId: UUID,
    val target: String?,
    val note: String? = null,
    val expectedVersion: Int? = null,
) {
    companion object {
        /** The longest note a client may send back with a return. */
        const val NOTE_MAX = 500
    }
}
