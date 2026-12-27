package bg.taxfiller.accounting.dto.profile

import bg.taxfiller.accounting.model.profile.Branch
import bg.taxfiller.accounting.model.profile.CompanyYear
import bg.taxfiller.accounting.model.profile.CreditCoefficient
import bg.taxfiller.accounting.model.profile.PayrollFacts
import bg.taxfiller.accounting.model.profile.Representative
import bg.taxfiller.accounting.model.profile.VatRegistration
import bg.taxfiller.accounting.model.profile.VatSettings
import jakarta.validation.constraints.NotNull
import java.util.UUID

/** `AccountingProfileData`: the bookkeeping facts of one client entity, each list with its history by date. */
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

/** `AccountingProfileCreate`: the entity and whatever facts are known already. */
data class AccountingProfileCreate(
    @field:NotNull val entityId: UUID? = null,
    val vatRegistrations: List<VatRegistration>? = null,
    val vatSettings: List<VatSettings>? = null,
    val creditCoefficients: List<CreditCoefficient>? = null,
    val branches: List<Branch>? = null,
    val representatives: List<Representative>? = null,
    val payroll: List<PayrollFacts>? = null,
    val companyYears: List<CompanyYear>? = null,
    val firstInactiveYear: Int? = null,
)
