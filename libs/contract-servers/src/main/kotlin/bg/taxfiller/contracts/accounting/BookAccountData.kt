// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `BookAccountData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class BookAccountData(
    val entityId: UUID,
    val clientId: UUID,
    val code: String,
    val name: String,
    val nameEn: String?,
    val type: String,
    val role: String?,
    val taxTag: String?,
    val currency: String?,
    val parentCode: String?,
    val verify: Boolean,
    val origin: String,
)
