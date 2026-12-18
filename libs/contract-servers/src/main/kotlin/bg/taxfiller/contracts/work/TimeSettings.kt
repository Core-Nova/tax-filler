// GENERATED from contracts/openapi/work.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.work

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `TimeSettings` of contracts/openapi/work.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class TimeSettings(
    val roundingMinutes: Int,
    val roundingMode: String,
    val currency: String? = null,
    val canManage: Boolean,
    val members: List<TimeSettingsMembersItem>,
    val services: List<TimeSettingsServicesItem>,
)
