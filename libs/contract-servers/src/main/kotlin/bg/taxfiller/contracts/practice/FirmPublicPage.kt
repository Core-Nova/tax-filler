// GENERATED from contracts/openapi/practice.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.practice

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `FirmPublicPage` of contracts/openapi/practice.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class FirmPublicPage(
    val enabled: Boolean,
    val slug: String? = null,
    val intro: PageTexts,
    val howItWorks: PageTexts,
    val serviceIds: List<UUID>,
    val leadOwnerId: UUID? = null,
    val notifyMemberIds: List<UUID>,
    val poaWithProposal: Boolean,
    val version: Int,
    val updatedAt: Instant? = null,
    val privacyUrl: String?,
    val privacyText: PrivacyTexts,
    val served: Boolean,
    val missing: List<String>,
)
