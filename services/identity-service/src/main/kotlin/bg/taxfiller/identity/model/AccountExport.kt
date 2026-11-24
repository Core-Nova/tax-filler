package bg.taxfiller.identity.model

import bg.taxfiller.identity.entity.ConsentEntity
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
    val consents: List<ConsentEntity>,
    val sessions: List<SessionInfo>,
    /** Whether a second factor is set up. Never the secret, the recovery codes or any hash. */
    val mfaEnrolled: Boolean,
)
