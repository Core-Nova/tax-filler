package bg.taxfiller.identity.mapper

import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecords
import java.time.Instant
import java.util.UUID

/**
 * V17: the audit record of an account a purge deleted (V49: the unconfirmed one too). Nobody asked, so the subject is the system itself
 * (identity-service, relationship `service`, bundle `inactivity_purge` or `unconfirmed_account_purge`), the permission is the one a person's own deletion
 * needs (`account.delete`) and the owner is the account, so the deletion shows in that account's access history and in
 * audit-service's trail like any other. Ids only.
 */
object PurgeAuditMapper {
    const val SERVICE = "identity-service"
    const val INACTIVITY = "inactivity_purge"

    /** V49: accounts whose address was never confirmed. */
    const val UNCONFIRMED = "unconfirmed_account_purge"
    const val PERMISSION = "account.delete"

    fun deletion(
        decisionId: UUID,
        userId: UUID,
        at: Instant,
        bundle: String,
    ): DecisionRecord =
        DecisionRecord(
            decisionId = decisionId.toString(),
            time = DecisionRecords.formatTime(at),
            service = SERVICE,
            subject = SERVICE,
            actor = null,
            relationship = "service",
            bundle = bundle,
            permission = PERMISSION,
            resourceType = "account",
            resourceId = userId.toString(),
            owner = userId.toString(),
            result = DecisionRecord.RESULT_ALLOW,
            reason = null,
            needsSecondApprover = false,
            requestId = null,
            traceId = null,
        )
}
