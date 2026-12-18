package bg.taxfiller.engine.dto

/** Body of `POST /v1/{country}/{year}/documents/required`: the answers so far. */
data class RequiredDocumentsRequest(
    val answers: Map<String, Any?> = emptyMap(),
)
