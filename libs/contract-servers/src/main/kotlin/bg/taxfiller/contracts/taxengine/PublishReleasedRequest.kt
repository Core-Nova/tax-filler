// GENERATED from contracts/openapi/tax-engine.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.taxengine

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `PublishReleasedRequest` of contracts/openapi/tax-engine.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PublishReleasedRequest(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val opensAt: Instant? = null,
    val closesAt: Instant? = null,
)
