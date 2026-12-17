package bg.taxfiller.identity.model

import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Relationships
import java.util.UUID

/** What a custodian token is issued for (AC05): the managed taxpayer (`sub`), the workspace (`ws`) and the scopes. */
data class CustodianTerms(
    val taxpayerId: UUID,
    val workspaceId: UUID,
    val scopes: Set<String>,
)

/** The answer to a custodian exchange request. */
sealed interface CustodianOutcome {
    data class Issued(
        val terms: CustodianTerms,
    ) : CustodianOutcome

    data class Refused(
        val reason: DenyReason,
    ) : CustodianOutcome

    /** The decision record could not be written: the exchange fails closed. */
    data object AuditUnavailable : CustodianOutcome

    /** Flag `identity.custodian_exchange` is off: the request is treated as one this server does not know. */
    data object Off : CustodianOutcome
}

object CustodianScopes {
    /**
     * The scopes of a custodian token: every grant scope whose permission the catalogue's custodian bundle holds, plainly
     * or conditionally (`case:read`, `case:write`, `case:create`, `documents:read`, `documents:write`, `filing:prepare`).
     * Informational for services: the decision function decides a custodian on its bundle, not on `scope`.
     */
    val ALL: Set<String> =
        Relationships.DELEGATE_SCOPES
            .filterValues { it in Relationships.CUSTODIAN.permissions || it in Relationships.CUSTODIAN.conditional }
            .keys
}
