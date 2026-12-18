// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `PortalRequestLine` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PortalRequestLine(
    val id: UUID,
    val title: String,
    val kind: String? = null,
    val period: String? = null,
    val note: String? = null,
    val required: Boolean,
    val received: Boolean,
)
