package bg.taxfiller.filing.dto

/**
 * Body of `POST /v1/cases/{id}/transitions`: the status to move to and, only when the client sends a return back
 * (`awaiting_client_approval` to `in_progress`), an optional [note] of at most 500 characters saying why.
 */
data class TransitionRequest(
    val to: String? = null,
    val note: String? = null,
)
