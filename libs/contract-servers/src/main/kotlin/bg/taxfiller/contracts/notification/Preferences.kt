// GENERATED from contracts/openapi/notification.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.notification

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `Preferences` of contracts/openapi/notification.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class Preferences(
    val locale: String,
    val timeZone: String,
    val quietHours: QuietHours,
    val digest: Digest,
    val notifications: List<NotificationSetting>,
    val deliveries: List<ChannelDelivery>? = null,
)
