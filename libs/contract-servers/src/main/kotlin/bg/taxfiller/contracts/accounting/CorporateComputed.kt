// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `CorporateComputed` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateComputed(
    val at: Instant,
    val by: String,
    val currency: String,
    val blocked: Boolean,
    val totalDue: String,
    val taxLoss: String,
    val stale: Boolean,
)
