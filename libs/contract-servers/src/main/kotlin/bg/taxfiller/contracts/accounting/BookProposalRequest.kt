// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `BookProposalRequest` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BookProposalRequest(
    val entityId: UUID,
    val source: String,
    val refs: List<UUID>? = null,
    val vatPeriodId: UUID? = null,
    val month: String? = null,
    val year: Int? = null,
    val rule: String? = null,
    val accounts: Map<String, UUID>? = null,
    val entryDate: LocalDate? = null,
)
