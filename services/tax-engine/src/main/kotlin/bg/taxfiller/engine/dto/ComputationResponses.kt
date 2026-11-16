package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.Issue
import bg.taxfiller.engine.model.Missing
import bg.taxfiller.engine.model.MoneySerializer
import com.fasterxml.jackson.databind.annotation.JsonSerialize
import java.math.BigDecimal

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

/**
 * Answer of `POST /v1/estimate`: the tax result (below 0 a refund) and a range around it, so the screen can say
 * "about". `verify` lists the provisional numbers used; the screen then carries the not-legal-advice line.
 */
data class EstimateResponse(
    val currency: String,
    @get:JsonSerialize(using = MoneySerializer::class) val result: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val low: BigDecimal,
    @get:JsonSerialize(using = MoneySerializer::class) val high: BigDecimal,
    val verify: List<String>,
)
