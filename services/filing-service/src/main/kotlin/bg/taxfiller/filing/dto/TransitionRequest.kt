package bg.taxfiller.filing.dto

/** Body of `POST /cases/{id}/transitions`: the status to move to. */
data class TransitionRequest(
    val to: String? = null,
)
