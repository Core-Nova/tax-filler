// GENERATED from contracts/openapi/notification.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.notification

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PreferencesUpdate` of contracts/openapi/notification.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PreferencesUpdate(
    val locale: String? = null,
    val quietHours: QuietHours? = null,
    val digest: DigestChange? = null,
    val settings: List<SettingChange>? = null,
)
