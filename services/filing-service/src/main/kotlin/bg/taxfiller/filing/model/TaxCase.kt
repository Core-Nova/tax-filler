package bg.taxfiller.filing.model

import java.time.Instant
import java.util.UUID

/** One return of a taxpayer in a country and year: the aggregate every case endpoint works on. */
data class TaxCase(
    val id: UUID,
    val taxpayerId: UUID,
    val taxYear: Int,
    /** ISO 3166-1 alpha-2 country of the return (CY09; every case before it is BG). */
    val country: String,
    /** ISO 4217 code of the case's money: the pack's currency when the case was opened (CY06). */
    val currency: String,
    val status: String,
    /** The pack version the engine last answered the case with (QX04): information, moved by every interview step. */
    val rulePackVersion: String?,
    val version: Int,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** Where the interview ended in a stop screen; null while questions are open. */
    val outcome: SavedOutcome? = null,
    /** Why the client sent the return back (PV11); cleared by the next status change. */
    val statusNote: String? = null,
    /** Who sent the return to the client and when (N07); cleared with [approval] when the case drops to `in_progress`. */
    val prepared: ApprovalMark? = null,
    /** Who approved the return (the client's `sub`) and when (N07); voided by any change. */
    val approval: ApprovalMark? = null,
    /** `original`, or `corrective` for a correction of a filed return (PV20). */
    val kind: String = KIND_ORIGINAL,
    /** The filed case this correction corrects and that case's frozen version (PV20); null for an original. */
    val originalCaseId: UUID? = null,
    val originalVersion: Int? = null,
    /** Who marked the return filed (the taxpayer in person) and when (PV20); null until then. */
    val filed: ApprovalMark? = null,
    /**
     * The pack version the case is pinned to (CY09): the registry's version when the case was opened, sent to the engine
     * on compute. Null only for a case from before CY09 without a stored version, until its next interview step pins it.
     */
    val packVersion: String? = null,
    /** The accountant workspace the case belongs to (AC03); null for a personal case. Set when a custodian opens it (AC06). */
    val workspaceId: UUID? = null,
    /** AF57: the firm she fills the questionnaire for (her own case, shared by a firm grant); null for self-filing. */
    val firmId: UUID? = null,
    /** AF57: the firm's client record of her; set together with [firmId]. */
    val firmClientId: UUID? = null,
    /** AF57: when she sent the questionnaire to the firm (`POST /v1/cases/{id}/submit`); null until then. */
    val submittedAt: Instant? = null,
    /** AF60: her own note of the day she paid the tax; nothing checks it with the NRA. */
    val paidOn: java.time.LocalDate? = null,
) {
    val isCorrective: Boolean get() = kind == KIND_CORRECTIVE

    /** AF57: a firm's client's case, whose answers are sealed with the taxpayer's data key. */
    val isFirmClient: Boolean get() = firmId != null

    /** Where tax-engine computes this case: `/v1/{country}/{year}/...` (CY05). */
    val jurisdiction: EngineJurisdiction get() = EngineJurisdiction(country, taxYear)

    companion object {
        const val KIND_ORIGINAL = "original"
        const val KIND_CORRECTIVE = "corrective"
    }
}

/** One step of client approval (N07): the actor's id (`act.sub`, else `sub`) and the time. Never a name. */
data class ApprovalMark(
    val by: UUID,
    val at: Instant,
)

/** The once-per-case usage events; the case repository remembers which were handed out. */
enum class UsageMarker {
    FIRST_ANSWER,
    DOCUMENTS_STARTED,
}
