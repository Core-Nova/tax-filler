// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `BankMatch` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BankMatch(
    val id: UUID,
    val entryId: UUID,
    val amount: String,
    val score: Int?,
    val reasons: List<EngineNote>,
    val matchedBy: String,
    val matchedAt: Instant,
)
