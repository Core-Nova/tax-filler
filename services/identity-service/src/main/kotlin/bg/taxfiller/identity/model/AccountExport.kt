package bg.taxfiller.identity.model

import bg.taxfiller.identity.entity.AccountantProfileEntity
import bg.taxfiller.identity.entity.ConsentRecordEntity
import bg.taxfiller.identity.entity.LegalAcceptanceEntity
import bg.taxfiller.identity.entity.LinkedAccountEntity
import java.time.Instant
import java.util.UUID

/** Everything identity-service holds about one account that its owner may take with them (GDPR art. 15 and 20). */
data class AccountExport(
    val id: UUID,
    val email: String,
    val emailVerified: Boolean,
    val status: String,
    val roles: List<String>,
    val createdAt: Instant,
    val lastSignInAt: Instant?,
    /** The consent history (D15), newest first. */
    val consents: List<ConsentRecordEntity>,
    val sessions: List<SessionInfo>,
    /** Whether a second factor is set up. Never the secret, the recovery codes or any hash. */
    val mfaEnrolled: Boolean,
    /** The account's phone number (AF21) and whether it is verified; null when it has none. */
    val phone: PhoneStatus? = null,
    val records: ExportRecords,
)

/** V49 (review L2-06): what else identity-service holds about the person, besides the account row and its sign-in data. */
data class ExportRecords(
    /** Linked outside accounts (Google), with the id the provider gave us. */
    val linkedAccounts: List<LinkedAccountEntity>,
    /** The accountant profile (N01); null when the person never asked for one. */
    val accountantProfile: AccountantProfileEntity?,
    /** The access the person gave to accountants and firms, also ended ones, newest first; not the access they hold. */
    val accessGiven: List<DelegationGrant>,
    /** Acceptances of the accountant documents the person made, for themselves or a firm (V46), newest first. */
    val acceptances: List<LegalAcceptanceEntity>,
)
