// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `PublicFirmPage` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PublicFirmPage(
    val firmId: UUID,
    val name: String? = null,
    val logoUrl: String? = null,
    val accent: String? = null,
    val intro: PageTexts,
    val howItWorks: PageTexts,
    val services: List<PublicFirmService>,
    val signUpOpen: Boolean,
    val pageVersion: Int,
    val trader: ConsumerTrader,
    val privacyUrl: String?,
    val privacyText: PrivacyTexts,
)
