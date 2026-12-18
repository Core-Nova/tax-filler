// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `BulkRequest` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BulkRequest(
    val ids: List<UUID>,
    val action: String,
    val input: Map<String, Any?>? = null,
)
