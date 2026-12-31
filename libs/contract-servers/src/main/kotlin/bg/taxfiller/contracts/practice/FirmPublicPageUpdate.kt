// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `FirmPublicPageUpdate` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FirmPublicPageUpdate(
    val enabled: Boolean,
    val slug: String? = null,
    val intro: PageTexts? = null,
    val howItWorks: PageTexts? = null,
    val serviceIds: List<UUID>? = null,
    val leadOwnerId: UUID? = null,
    val notifyMemberIds: List<UUID>? = null,
    val poaWithProposal: Boolean? = null,
    val privacyUrl: String? = null,
    val privacyText: PrivacyTexts? = null,
)
