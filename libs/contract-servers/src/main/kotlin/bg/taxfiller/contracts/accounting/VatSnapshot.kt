// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `VatSnapshot` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatSnapshot(
    val revision: Int,
    val packVersion: String,
    val packChecksum: String,
    val currency: String,
    val checksum: String,
    val closedAt: Instant,
    val closedBy: String,
    val files: List<VatSnapshotFileInfo>,
    val `return`: VatReturn,
)
