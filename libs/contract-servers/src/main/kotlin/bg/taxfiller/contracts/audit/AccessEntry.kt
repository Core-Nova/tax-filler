// GENERATED from contracts/openapi/audit.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.audit

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `AccessEntry` of contracts/openapi/audit.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AccessEntry(
    val decisionId: UUID,
    val time: Instant,
    val actor: AccessActor,
    val service: String,
    val permission: String,
    val resourceType: String,
    val result: String,
    val clientId: UUID? = null,
)
