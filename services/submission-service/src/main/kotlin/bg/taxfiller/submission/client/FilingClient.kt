package bg.taxfiller.submission.client

import bg.taxfiller.submission.model.ChildrenDeclaration
import bg.taxfiller.submission.model.FilingCase
import bg.taxfiller.submission.model.FilingComputation
import bg.taxfiller.submission.model.ReliefParties
import java.util.UUID

/**
 * What submission-service needs from filing-service. The caller's bearer token is forwarded, so filing
 * authorizes on the token itself (owner or delegate). An interface so tests can stand in for it.
 */
interface FilingClient {
    /** `GET /v1/cases/{id}`; throws [FilingCaseNotFoundException] when filing answers 404. */
    fun case(
        caseId: UUID,
        bearerToken: String,
    ): FilingCase

    /** How many entries `GET /v1/cases/{id}/missing` lists. */
    fun missingCount(
        caseId: UUID,
        bearerToken: String,
    ): Int

    /** `GET /v1/cases/{id}/computation`. */
    fun computation(
        caseId: UUID,
        bearerToken: String,
    ): FilingComputation

    /** `GET /v1/cases/{id}/details/children`: the declarant and the children for forms 2005 and 2006. */
    fun childrenDeclaration(
        caseId: UUID,
        bearerToken: String,
    ): ChildrenDeclaration

    /**
     * The spouse and the repaired home's address of the details (`GET /v1/cases/{id}/details`) for Appendix 10. The whole
     * personal number is asked for first (the owner in person gets it); a refusal falls back to the masked read.
     */
    fun reliefParties(
        caseId: UUID,
        bearerToken: String,
    ): ReliefParties
}

/** filing-service does not know the case, or the caller may not see it. */
class FilingCaseNotFoundException : RuntimeException("case not found")

/** filing-service or tax-engine did not answer (connection failure, 5xx, 503 `engine_unavailable`). Carries no payload. */
class FilingUnavailableException(
    cause: Throwable? = null,
) : RuntimeException("filing-service is unavailable", cause)

/** filing-service answered 409, for example `case_changed`. */
class FilingConflictException(
    val code: String,
) : RuntimeException("filing-service conflict: $code")
