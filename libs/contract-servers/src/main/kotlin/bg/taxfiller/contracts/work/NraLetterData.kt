// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `NraLetterData` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class NraLetterData(
    val title: String,
    val entityId: UUID,
    val clientId: UUID,
    val due: LocalDate,
    val ownerId: UUID? = null,
    val receivedVia: String? = null,
    val documentId: UUID? = null,
    val nraReference: String? = null,
    val partnerApprovedBy: UUID? = null,
)
