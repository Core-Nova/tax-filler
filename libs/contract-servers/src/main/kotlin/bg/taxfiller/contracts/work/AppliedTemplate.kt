// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `AppliedTemplate` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AppliedTemplate(
    val templateId: UUID,
    val version: Int,
    val kind: String,
    val taskIds: List<UUID>,
    val requestId: UUID? = null,
    val stepsAdded: Int,
    val missing: List<String>,
)
