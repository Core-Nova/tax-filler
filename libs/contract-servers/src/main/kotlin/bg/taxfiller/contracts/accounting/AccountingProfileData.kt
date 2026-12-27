// GENERATED from contracts/openapi/accounting.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.accounting

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import java.util.UUID

/** `AccountingProfileData` of contracts/openapi/accounting.yaml: a shape the service answers or accepts. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class AccountingProfileData(
    val entityId: UUID,
    val clientId: UUID,
    val vatRegistrations: List<VatRegistration>,
    val vatSettings: List<VatSettings>,
    val creditCoefficients: List<CreditCoefficient>,
    val branches: List<Branch>,
    val representatives: List<Representative>,
    val payroll: List<PayrollFacts>,
    val companyYears: List<CompanyYear>,
    val firstInactiveYear: Int?,
)
