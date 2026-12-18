// GENERATED from contracts/openapi/submission.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.submission

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `PrepareRequest` of contracts/openapi/submission.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PrepareRequest(
    val caseId: UUID,
    val caseVersion: Int,
)
