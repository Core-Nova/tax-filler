// GENERATED from contracts/openapi/notification.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.notification

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `Device` of contracts/openapi/notification.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Device(
    val id: UUID,
    val platform: String,
    val registeredAt: Instant,
    val lastSeenAt: Instant,
)
