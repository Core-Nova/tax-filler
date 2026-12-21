// GENERATED from contracts/openapi/notification.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.notification

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `SettingChange` of contracts/openapi/notification.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class SettingChange(
    val eventKey: String,
    val channel: String,
    val enabled: Boolean? = null,
    val reset: Boolean? = null,
)
