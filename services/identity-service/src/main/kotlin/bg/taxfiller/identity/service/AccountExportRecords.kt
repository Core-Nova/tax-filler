package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.ExportRecords
import bg.taxfiller.identity.repository.AccountantProfileRepository
import bg.taxfiller.identity.repository.DelegationGrantRepository
import bg.taxfiller.identity.repository.ExternalIdentityRepository
import bg.taxfiller.identity.repository.LegalAcceptanceRepository
import org.springframework.stereotype.Component
import java.util.UUID

/** V49: gathers what the export holds beyond the account itself. A new kind of record of a person is added here. */
@Component
class AccountExportRecords(
    private val links: ExternalIdentityRepository,
    private val profiles: AccountantProfileRepository,
    private val grants: DelegationGrantRepository,
    private val acceptances: LegalAcceptanceRepository,
) {
    fun of(userId: UUID) =
        ExportRecords(links.linkedAccountsOf(userId), profiles.find(userId), grants.listGiven(userId), acceptances.allBy(userId))
}
