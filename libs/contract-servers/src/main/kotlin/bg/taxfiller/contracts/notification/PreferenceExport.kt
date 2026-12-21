// GENERATED from contracts/openapi/notification.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.notification

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `PreferenceExport` of contracts/openapi/notification.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PreferenceExport(
    val locale: String?,
    val quietHours: PreferenceExportQuietHours?,
    val channels: List<PreferenceExportChannelsItem>,
    val email: List<PreferenceExportEmailItem>,
    val texts: PreferenceExportTexts,
    val digest: PreferenceExportDigest?,
    val urgentOnly: List<PreferenceExportUrgentOnlyItem>,
    val mutes: List<PreferenceExportMutesItem>,
)
