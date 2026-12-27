// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `CorporateForecastInterest` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class CorporateForecastInterest(
    val base: String,
    val from: LocalDate,
    val to: LocalDate,
    val days: Int,
    val percent: String?,
    val amount: String?,
    val explanation: BgEn,
    val legalRef: String,
)
