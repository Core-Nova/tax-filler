// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `AccountingProfile` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AccountingProfile(
    val id: UUID,
    val type: String,
    val version: Int,
    val firmId: UUID,
    val data: AccountingProfileData,
    val status: AccountingProfileStatus,
    val actions: List<Action>,
    val lock: Lock?,
    val links: Map<String, String>? = null,
    val createdAt: Instant? = null,
    val updatedAt: Instant? = null,
)
