// GENERATED from contracts/openapi/identity.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.identity

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.Instant
import java.util.UUID

/** `AccountExportAccessGivenItem` of contracts/openapi/identity.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AccountExportAccessGivenItem(
    val id: UUID,
    val granteeKind: String,
    val accountantUserId: UUID,
    val firmId: UUID?,
    val scopes: List<String>,
    val taxYears: List<Int>,
    val countries: List<String>,
    val createdAt: Instant,
    val expiresAt: Instant,
    val status: String,
    val revokedAt: Instant?,
)
