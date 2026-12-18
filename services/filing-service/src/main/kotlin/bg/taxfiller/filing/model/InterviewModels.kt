package bg.taxfiller.filing.model

import com.fasterxml.jackson.databind.JsonNode

/** One interview step of a case: the engine's step, the stored answer to the question shown, and all answers. */
data class InterviewStep(
    val case: TaxCase,
    /** The engine's step: question, progress, blocks, done. */
    val step: JsonNode,
    val currentValue: Any?,
    val answers: Map<String, Any?>,
)

/** An answer to store: the question, the value, the case version the caller saw (`If-Match`) and the step view wanted. */
data class AnswerInput(
    val key: String,
    val value: Any?,
    val expectedVersion: Int?,
    /** `block` for the page of questions, else null. */
    val view: String?,
)
