// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `AccountingProfileCreate` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AccountingProfileCreate(
    val entityId: UUID,
    val vatRegistrations: List<VatRegistration>? = null,
    val vatSettings: List<VatSettings>? = null,
    val creditCoefficients: List<CreditCoefficient>? = null,
    val branches: List<Branch>? = null,
    val representatives: List<Representative>? = null,
    val payroll: List<PayrollFacts>? = null,
    val companyYears: List<CompanyYear>? = null,
    val firstInactiveYear: Int? = null,
)
