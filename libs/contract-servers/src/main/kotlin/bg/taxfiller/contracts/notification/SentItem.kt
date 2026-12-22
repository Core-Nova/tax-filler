// GENERATED from contracts/openapi/notification.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.notification

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `SentItem` of contracts/openapi/notification.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class SentItem(
    val eventId: UUID,
    val eventKey: String,
    val at: Instant,
    val readAt: Instant? = null,
    val inboxItemId: UUID? = null,
    val link: String,
    val channels: List<SentChannel>,
)
