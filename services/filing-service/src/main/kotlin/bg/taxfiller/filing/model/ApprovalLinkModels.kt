package bg.taxfiller.filing.model

import java.util.UUID

/**
 * What an approval token says (AC07): identity-service issued it once the client of a managed taxpayer opened the mailed
 * link and typed the mailed code. [actor] is `link:<link id>` (the audit actor), [amr] `link` and `otp`. The binding is
 * [caseId] at [caseVersion] (and the preparation [preparationId]) in [workspaceId]; this service checks it against the
 * case again before anything is shown or decided.
 */
data class LinkClaims(
    val linkId: UUID,
    val taxpayerId: UUID,
    val caseId: UUID,
    val caseVersion: Int,
    val preparationId: UUID?,
    val workspaceId: UUID,
    val actor: String,
    val amr: Set<String>,
)

/** Verifies an approval token (signature, issuer, its own audience, expiry) and reads its claims; null when refused. */
fun interface ApprovalLinkTokens {
    fun verify(token: String): LinkClaims?
}

/** The client's answer through the link. */
enum class LinkDecisionKind(
    val wire: String,
) {
    APPROVE("approve"),
    DECLINE("decline"),
    ;

    companion object {
        fun fromWire(value: String?): LinkDecisionKind? = entries.firstOrNull { it.wire == value }
    }
}

/** A decision to record: approve, or decline with the client's [reason] (required, at most [REASON_MAX] characters). */
data class LinkDecision(
    val kind: LinkDecisionKind,
    val reason: String?,
) {
    companion object {
        const val REASON_MAX = 500
    }
}

/** What the link page shows (AC07): the bound case, the stored result of its version (null: none stored) and the preparation. */
data class LinkCaseView(
    val case: bg.taxfiller.filing.TaxCase,
    val computation: StoredComputation?,
    val preparationId: UUID?,
)
