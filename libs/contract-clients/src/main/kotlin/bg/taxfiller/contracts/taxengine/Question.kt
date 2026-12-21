// GENERATED from contracts/openapi/tax-engine.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.math.BigDecimal

/** `Question` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Question(
    val key: String,
    val block: String,
    val type: String,
    val text: Map<String, String>,
    val help: Map<String, String>? = null,
    val options: List<Option>? = null,
    val `when`: Map<String, Any?>? = null,
    val min: BigDecimal? = null,
    val max: BigDecimal? = null,
    val maxLength: Int? = null,
    val placeholder: Map<String, String>? = null,
    val guide: Map<String, String>? = null,
    val dataCategory: String? = null,
    val noneValues: List<String>? = null,
)
