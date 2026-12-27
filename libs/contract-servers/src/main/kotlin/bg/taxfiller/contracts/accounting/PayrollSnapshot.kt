// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `PayrollSnapshot` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PayrollSnapshot(
    val revision: Int,
    val packVersion: String,
    val packChecksum: String,
    val currency: String,
    val totals: PayrollRunTotals,
    val checksum: String,
    val closedAt: Instant,
    val closedBy: String,
)
