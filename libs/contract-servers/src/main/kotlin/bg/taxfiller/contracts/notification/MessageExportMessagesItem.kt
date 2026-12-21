// GENERATED from contracts/openapi/notification.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.notification

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant

/** `MessageExportMessagesItem` of contracts/openapi/notification.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class MessageExportMessagesItem(
    val template: String,
    val locale: String,
    val status: String,
    val reason: String? = null,
    val requestedAt: Instant,
    val updatedAt: Instant,
)
