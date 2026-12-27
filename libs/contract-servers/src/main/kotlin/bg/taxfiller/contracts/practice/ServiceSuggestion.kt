// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `ServiceSuggestion` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class ServiceSuggestion(
    val serviceKey: String,
    val name: LocalisedText,
    val group: String,
    val recurrence: String,
    val entityId: UUID,
    val reason: LocalisedText,
    val firmService: FirmServiceRef? = null,
)
