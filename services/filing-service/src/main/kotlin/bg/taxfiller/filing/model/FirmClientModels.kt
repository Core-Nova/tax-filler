package bg.taxfiller.filing.model

import java.time.Instant
import java.util.UUID

/**
 * Whether the taxpayer gave a firm a live grant (AX04, `granteeKind firm`) for a year and country (AF57). Asked of
 * identity-service with her own token, never from its database; an interface so tests can stand in for it.
 */
interface FirmGrantSource {
    /** True when a grant to [firmId] covering [taxYear] and [country] is active now. [GrantsUnavailableException] when identity cannot answer. */
    fun hasLiveFirmGrant(
        firmId: UUID,
        taxYear: Int,
        country: String,
        bearerToken: String,
    ): Boolean
}

/** identity-service did not answer (network, timeout, 5xx). Carries no request data. */
class GrantsUnavailableException(
    cause: Throwable? = null,
) : RuntimeException("identity-service is unavailable", cause)

/**
 * Whether an account is an active portal contact of a firm's client group (AF57), from filing-service's own copy of
 * practice-service's `practice.portal.access_changed.v1`; never practice-service's database.
 */
interface PortalContacts {
    fun isActiveContact(
        accountId: UUID,
        firmId: UUID,
        clientId: UUID,
    ): Boolean
}

/** One `practice.portal.access_changed.v1` as filing-service keeps it: ids, whether it is active, and when. */
data class PortalAccessChange(
    val portalAccessId: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val accountId: UUID?,
    val active: Boolean,
    val occurredAt: Instant,
)

/** `POST /v1/cases/firm-client` as the service reads it (AF57). */
data class FirmClientCase(
    val country: String,
    val taxYear: Int,
    val firmId: UUID,
    val clientId: UUID,
)

/** Why the answers of a firm's client's case are locked (AF57): the wire value of `answers_locked.reason`. */
enum class AnswerLockReason(
    val wire: String,
) {
    SENT_FOR_APPROVAL("sent_for_approval"),
    APPROVED("approved"),
    FILED("filed"),
    ;

    companion object {
        /** The lock of a case in [status]; null while she may still change her answers. */
        fun of(status: CaseStatus?): AnswerLockReason? =
            when (status) {
                CaseStatus.AWAITING_CLIENT_APPROVAL -> SENT_FOR_APPROVAL
                CaseStatus.APPROVED -> APPROVED
                CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CORRECTING, CaseStatus.CLOSED -> FILED
                else -> null
            }
    }
}

/** One block of the questionnaire as the engine sees it (key, title, `done|current|todo`). */
data class BlockProgress(
    val key: String,
    val title: Map<String, String>?,
    val state: String,
)

/** `GET /v1/cases/{id}/progress` (AF57). */
data class CaseProgress(
    val blocks: List<BlockProgress>,
    val answered: Int,
    val total: Int,
    /** True when no required question is open (the engine's `done`). */
    val complete: Boolean,
    val submittedAt: java.time.Instant?,
    val lockReason: AnswerLockReason?,
)

/** The notice keys after the firm filed (AF60), by the sign of the result; nothing when nothing is due either way. */
object FiledNoticeKeys {
    const val TAX_TO_PAY = "case.tax_to_pay"
    const val REFUND_DUE = "case.refund_due"

    /** V28: the recipient is the taxpayer's own account, not a firm member or a portal contact. */
    const val AUDIENCE_ACCOUNT = "account"

    /** A person's own notice has no firm: notification-service takes an `account` key with the nil firm id only (O05). */
    val NO_FIRM: java.util.UUID = java.util.UUID(0L, 0L)
}

/** A `{bg, en}` text of the rule pack, as the engine's JSON carries it. */
object LocalTexts {
    /** The text's languages, or null when [node] is not an object of strings. */
    fun of(node: com.fasterxml.jackson.databind.JsonNode?): Map<String, String>? {
        if (node == null || !node.isObject) return null
        return node.properties().associate { (lang, text) -> lang to text.asText() }
    }
}

/**
 * filing-service's own token for tax-engine's required-documents rules, used when a service (work-service's sync, AF58)
 * asks for a firm's client's required documents. Throws [bg.taxfiller.filing.client.EngineUnavailableException] when no
 * token can be had.
 */
fun interface RulesTokenSource {
    fun token(): String
}
