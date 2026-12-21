// GENERATED from contracts/openapi/notification.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.notification

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `InboxItem` of contracts/openapi/notification.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class InboxItem(
    val id: UUID,
    val eventKey: String,
    val title: String,
    val body: String,
    val path: String,
    val createdAt: Instant,
    val readAt: Instant? = null,
    val audience: String? = null,
)
