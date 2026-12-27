// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `AccountLedger` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AccountLedger(
    val accountId: UUID,
    val code: String,
    val name: String,
    val from: String,
    val to: String,
    val currency: String,
    val opening: Sides,
    val turnover: Sides,
    val closing: Sides,
    val items: List<AccountLedgerRow>,
    val nextCursor: String?,
)
