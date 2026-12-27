// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.time.LocalDate

/** `AccountingProfileOnDay` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AccountingProfileOnDay(
    val on: LocalDate,
    val vatRegistration: VatRegistration? = null,
    val vatSettings: VatSettings? = null,
    val creditCoefficient: String? = null,
    val branches: List<Branch>,
    val representative: Representative? = null,
    val payroll: PayrollFacts? = null,
    val companyYear: CompanyYear? = null,
)
