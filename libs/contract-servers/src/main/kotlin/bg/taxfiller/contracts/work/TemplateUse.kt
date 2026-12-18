// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `TemplateUse` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TemplateUse(
    val templateId: UUID,
    val version: Int,
    val kind: String,
    val targetType: String,
    val targetId: UUID,
    val usedBy: String,
    val usedAt: Instant,
)
