package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.Issue
import bg.taxfiller.engine.model.Missing

/** Answer of `POST /v1/{year}/validate`: the issues only, cheap enough for every answer. */
data class ValidationResponse(
    val currency: String,
    val issues: List<Issue>,
)

/** Answer of `POST /v1/{year}/missing`: what is still needed, each pointing to a question, a document or a detail. */
data class MissingResponse(
    val currency: String,
    val missing: List<Missing>,
)
