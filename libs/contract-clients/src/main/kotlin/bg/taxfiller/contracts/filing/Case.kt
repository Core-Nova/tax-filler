// GENERATED from contracts/openapi/filing.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.filing

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Case` of contracts/openapi/filing.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Case(
    val id: UUID,
    val taxpayerId: UUID? = null,
    val taxYear: Int,
    val country: String? = null,
    val jurisdiction: Jurisdiction? = null,
    val currency: String,
    val status: String,
    val statusNote: String? = null,
    val version: Int,
    val preparedBy: UUID? = null,
    val preparedAt: Instant? = null,
    val approvedBy: UUID? = null,
    val approvedAt: Instant? = null,
    val kind: String? = null,
    val originalCaseId: UUID? = null,
    val originalVersion: Int? = null,
    val filedBy: UUID? = null,
    val filedAt: Instant? = null,
    val firmId: UUID? = null,
    val firmClientId: UUID? = null,
    val outcome: SavedOutcome? = null,
)
