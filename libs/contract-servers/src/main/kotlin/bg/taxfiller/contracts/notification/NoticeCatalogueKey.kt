// GENERATED from contracts/openapi/notification.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.notification

import com.fasterxml.jackson.annotation.JsonIgnoreProperties

/** `NoticeCatalogueKey` of contracts/openapi/notification.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class NoticeCatalogueKey(
    val key: String,
    val label: String,
    val title: String,
    val body: String,
    val smsText: String? = null,
    val channels: NoticeCatalogueKeyChannels,
)
