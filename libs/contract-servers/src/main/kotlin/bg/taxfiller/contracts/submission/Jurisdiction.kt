// GENERATED from contracts/openapi/submission.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.submission

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Jurisdiction` of contracts/openapi/submission.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Jurisdiction(
    val country: String,
    val taxYear: Int,
    val packVersion: String? = null,
    val currency: String? = null,
    val languages: List<String>? = null,
)
