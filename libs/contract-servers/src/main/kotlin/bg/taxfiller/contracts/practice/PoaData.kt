// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `PoaData` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PoaData(
    val clientId: UUID,
    val entityId: UUID,
    val scope: String,
    val signedOn: LocalDate? = null,
    val expiresOn: LocalDate? = null,
    val registeredOn: LocalDate? = null,
    val documentId: UUID? = null,
    val holderKind: String? = null,
    val holderId: UUID? = null,
    val capabilities: List<String>? = null,
    val proposalId: UUID? = null,
    val holderName: String? = null,
    val approvedAt: Instant? = null,
    val withdrawnAt: Instant? = null,
    val preparedAt: Instant? = null,
)
