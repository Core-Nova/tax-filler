// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate
import java.util.UUID

/** `PortalRequest` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PortalRequest(
    val id: UUID,
    val clientId: UUID,
    val title: String? = null,
    val status: String,
    val due: LocalDate? = null,
    val progress: PortalRequestProgress,
    val lines: List<PortalRequestLine>,
    val version: Int? = null,
    val kind: String? = null,
    val caseId: UUID? = null,
)
