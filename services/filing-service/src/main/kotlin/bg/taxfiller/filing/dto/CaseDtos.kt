package bg.taxfiller.filing.dto

import bg.taxfiller.filing.model.SavedOutcome
import bg.taxfiller.filing.model.TaxCase
import com.fasterxml.jackson.databind.JsonNode
import java.util.UUID

/** Both optional (CY09): a missing country or year is the registry's default jurisdiction. */
data class CreateCaseRequest(
    val taxYear: Int? = null,
    /** ISO 3166-1 alpha-2. */
    val country: String? = null,
)

/** The jurisdiction a case is pinned to (CY09): country, tax year, pack version and the pack's currency. */
data class CaseJurisdiction(
    val country: String,
    val taxYear: Int,
    /** Null only for a case from before CY09 that no interview step has pinned yet. */
    val packVersion: String?,
    val currency: String,
)

data class CaseResponse(
    val id: UUID,
    val taxYear: Int,
    val currency: String,
    val status: String,
    val version: Int,
    /** Where the interview ended in a stop screen (reason, deciding question, pack version); null while questions are open. */
    val outcome: SavedOutcome? = null,
    /** Whose case it is (token `sub` of the owner), so a service holding the caller's token can decide on it. */
    val taxpayerId: UUID? = null,
    /** Why the client sent the return back (PV11), until the next status change; null otherwise. */
    val statusNote: String? = null,
    /** Who sent the return to the client (actor id: the accountant, or the owner) and when (N07); null otherwise. */
    val preparedBy: UUID? = null,
    val preparedAt: java.time.Instant? = null,
    /** Who approved it (the client's `sub`) and when (N07); cleared by any change to the case. */
    val approvedBy: UUID? = null,
    val approvedAt: java.time.Instant? = null,
    /** `original`, or `corrective` for a correction of a filed return (PV20). */
    val kind: String = TaxCase.KIND_ORIGINAL,
    /** The filed case a correction corrects and its frozen version (PV20); null for an original. */
    val originalCaseId: UUID? = null,
    val originalVersion: Int? = null,
    /** Who marked the return filed (the taxpayer's `sub`) and when (PV20); null until then. */
    val filedBy: UUID? = null,
    val filedAt: java.time.Instant? = null,
    /** ISO 3166-1 alpha-2 country of the return (CY09). */
    val country: String = "BG",
    /** Country, year, pinned pack version and currency (CY09). */
    val jurisdiction: CaseJurisdiction? = null,
    /** AF57: the firm and the firm's client record of a firm's client's case; null for self-filing. */
    val firmId: UUID? = null,
    val firmClientId: UUID? = null,
) {
    companion object {
        fun of(case: TaxCase) =
            CaseResponse(
                case.id,
                case.taxYear,
                case.currency,
                case.status,
                case.version,
                case.outcome,
                case.taxpayerId,
                case.statusNote,
                case.prepared?.by,
                case.prepared?.at,
                case.approval?.by,
                case.approval?.at,
                case.kind,
                case.originalCaseId,
                case.originalVersion,
                case.filed?.by,
                case.filed?.at,
                case.country,
                CaseJurisdiction(case.country, case.taxYear, case.packVersion, case.currency),
                case.firmId,
                case.firmClientId,
            )
    }
}

/** `POST /v1/cases/firm-client` (AF57): the case of a firm's client, all four required. */
data class FirmClientCaseRequest(
    val taxYear: Int? = null,
    /** ISO 3166-1 alpha-2. */
    val country: String? = null,
    val firmId: UUID? = null,
    val clientId: UUID? = null,
)

data class AnswerRequest(
    val value: Any?,
)

data class InterviewResponse(
    val case: CaseResponse,
    /** The engine's step: question, progress, blocks, done. */
    val step: JsonNode,
    /** The stored answer to the question being asked, when the user is revisiting it. */
    val currentValue: Any?,
    val answers: Map<String, Any?>,
)

/** `GET /cases/{id}/answers`: the case and its stored answers by question key. */
data class StoredAnswersResponse(
    val case: CaseResponse,
    val answers: Map<String, Any?>,
)
