// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `VatImport` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class VatImport(
    val id: UUID,
    val periodId: UUID,
    val checksum: String,
    val files: List<String>,
    val entries: Int,
    val duplicates: Int,
    val declaredCells: Map<String, String>,
    val findings: List<VatFinding>,
    val createdAt: Instant,
)
