package bg.taxfiller.submission.service

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.submission.client.FilingCaseNotFoundException
import bg.taxfiller.submission.client.FilingClient
import bg.taxfiller.submission.client.FilingConflictException
import bg.taxfiller.submission.client.FilingUnavailableException
import bg.taxfiller.submission.model.ComputationIssue
import bg.taxfiller.submission.model.FilingCase
import bg.taxfiller.submission.model.FilingComputation
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import org.springframework.stereotype.Service
import java.util.UUID

/** A case that passed every precondition, with the computation to snapshot. */
data class VerifiedCase(
    val case: FilingCase,
    val computation: FilingComputation,
)

/**
 * The preconditions of "prepare", each blocking on its own: the caller may prepare, the case version is the
 * one reviewed, the case is complete, tax-engine reported no errors. Asks filing-service with the caller's own token.
 */
@Service
class PreconditionService(
    private val filing: FilingClient,
    private val guard: PermissionGuard,
) {
    /**
     * The case, when the caller may prepare it (`filing.prepare` on the case, decided by the shared decision function
     * with the owner filing-service reports): 404 `case_not_found` for no relationship, else 403 with the reason.
     */
    fun visibleCase(
        principal: Principal,
        bearerToken: String,
        caseId: UUID,
    ): FilingCase {
        val case = upstream { filing.case(caseId, bearerToken) }
        guard.require(principal, Permission.FILING_PREPARE, resourceOf(case), CASE_NOT_FOUND)
        return case
    }

    fun verify(
        principal: Principal,
        bearerToken: String,
        caseId: UUID,
        caseVersion: Int,
    ): VerifiedCase {
        val case = visibleCase(principal, bearerToken, caseId)
        if (case.version != caseVersion) throw changed()
        val missing = upstream { filing.missingCount(caseId, bearerToken) }
        if (missing > 0) throw ConflictException("case_not_complete", "The return is not complete")
        val computation = upstream { filing.computation(caseId, bearerToken) }
        if (computation.caseVersion != caseVersion) throw changed()
        val errors = errorsOf(computation)
        if (errors.isNotEmpty()) throw ComputationHasErrorsException(errors)
        return VerifiedCase(case, computation)
    }

    private fun errorsOf(computation: FilingComputation): List<ComputationIssue> {
        val issues = computation.computation["issues"] ?: return emptyList()
        return issues
            .filter { it["severity"]?.asText() == "ERROR" }
            .map { ComputationIssue(it["refs"]?.firstOrNull()?.asText() ?: "computation", it["code"]?.asText() ?: "unknown") }
    }

    private fun <T> upstream(call: () -> T): T =
        try {
            call()
        } catch (_: FilingCaseNotFoundException) {
            throw NotFoundException(CASE_NOT_FOUND)
        } catch (_: FilingUnavailableException) {
            throw upstreamUnavailable()
        } catch (_: FilingConflictException) {
            throw changed()
        }

    private fun changed() = ConflictException("case_changed", "Someone else changed this return")

    private companion object {
        const val CASE_NOT_FOUND = "case_not_found"

        /** Approved or submitted cases are locked (`case_locked`), as filing-service locks them. */
        val LOCKED_STATUSES = setOf("approved", "filing", "filed", "closed")

        fun resourceOf(case: FilingCase): Resource =
            Resource(
                type = "case",
                id = case.id.toString(),
                owner = case.taxpayerId?.toString(),
                taxYear = case.taxYear,
                locked = case.status in LOCKED_STATUSES,
            )
    }
}
