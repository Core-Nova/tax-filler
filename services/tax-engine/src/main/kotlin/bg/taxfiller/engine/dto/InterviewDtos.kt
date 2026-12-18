package bg.taxfiller.engine.dto

import bg.taxfiller.engine.rules.RulePack
import com.fasterxml.jackson.annotation.JsonUnwrapped

/** The rule pack as loaded, with the checksum of its files next to the version (H02). */
data class RulePackResponse(
    @field:JsonUnwrapped val pack: RulePack,
    val packChecksum: String,
)

data class NextRequest(
    val answers: Map<String, Any?> = emptyMap(),
    val at: String? = null,
    val view: String? = null,
)

data class ValidateRequest(
    val key: String,
    val value: Any?,
)

data class ValidateResponse(
    val valid: Boolean,
    val code: String? = null,
)
