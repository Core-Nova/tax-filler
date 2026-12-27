package bg.taxfiller.accounting.mapper.profile

import bg.taxfiller.accounting.dto.profile.AccountingProfileCreate
import bg.taxfiller.accounting.dto.profile.AccountingProfileData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.records.RecordEnvelope

/** Accounting profiles, model and wire. */
class ProfileDtoMapper(
    private val requests: RequestMapper,
) {
    fun envelope(view: RecordView<ProfileData>): RecordEnvelope<AccountingProfileData> {
        val record = view.record
        val data = record.data
        return requests.envelope(
            view,
            AccountingProfileData(
                entityId = record.entityId,
                clientId = record.clientId,
                vatRegistrations = data.vatRegistrations,
                vatSettings = data.vatSettings,
                creditCoefficients = data.creditCoefficients,
                branches = data.branches,
                representatives = data.representatives,
                payroll = data.payroll,
                companyYears = data.companyYears,
                firstInactiveYear = data.firstInactiveYear,
            ),
        )
    }

    fun data(body: AccountingProfileCreate): ProfileData =
        ProfileData(
            vatRegistrations = body.vatRegistrations.orEmpty(),
            vatSettings = body.vatSettings.orEmpty(),
            creditCoefficients = body.creditCoefficients.orEmpty(),
            branches = body.branches.orEmpty(),
            representatives = body.representatives.orEmpty(),
            payroll = body.payroll.orEmpty(),
            companyYears = body.companyYears.orEmpty(),
            firstInactiveYear = body.firstInactiveYear,
        )
}
