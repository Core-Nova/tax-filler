// GENERATED from contracts/openapi/filing.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.math.BigDecimal

/** `ProposalField` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ProposalField(
    val key: String,
    val label: Map<String, String>,
    val type: String,
    val required: Boolean,
    val value: Any? = null,
    val confidence: BigDecimal,
    val page: Int? = null,
    val bbox: List<BigDecimal>? = null,
    val checks: List<FieldCheck>? = null,
)
