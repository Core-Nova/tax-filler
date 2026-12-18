package bg.taxfiller.filing.client

import bg.taxfiller.filing.model.EngineCaseInput
import bg.taxfiller.filing.model.EngineJurisdiction
import com.fasterxml.jackson.databind.JsonNode

/** What filing-service needs from tax-engine. An interface so tests can stand in for it. */
interface EngineClient {
    /** The next step for these answers, as the engine's JSON. */
    fun next(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
        at: String? = null,
        view: String? = null,
    ): JsonNode

    /** Null when the answer is valid, otherwise a stable error code. */
    fun validate(
        jurisdiction: EngineJurisdiction,
        key: String,
        value: Any?,
        bearerToken: String,
    ): String?

    /** The engine's required-documents JSON for these answers. */
    fun requiredDocuments(
        jurisdiction: EngineJurisdiction,
        answers: Map<String, Any?>,
        bearerToken: String,
    ): JsonNode

    /** Labels and types of a document type's fields; null when the engine does not know the type. */
    fun documentFields(
        jurisdiction: EngineJurisdiction,
        docType: String,
        bearerToken: String,
    ): JsonNode?

    /** The engine's `Computation` for this input; throws [EngineUnavailableException] when it cannot answer. */
    fun compute(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode

    /** The engine's `{ currency, missing }` for this input; throws [EngineUnavailableException] when it cannot answer. */
    fun missing(
        jurisdiction: EngineJurisdiction,
        input: EngineCaseInput,
        bearerToken: String,
    ): JsonNode
}

/** tax-engine could not be reached or failed. Carries no request data. */
class EngineUnavailableException(
    cause: Throwable? = null,
) : RuntimeException("tax-engine is unavailable", cause)
