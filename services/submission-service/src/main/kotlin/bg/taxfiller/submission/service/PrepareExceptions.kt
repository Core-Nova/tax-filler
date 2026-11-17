package bg.taxfiller.submission.service

import bg.taxfiller.submission.model.ComputationIssue
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

/** 422 `computation_has_errors`: tax-engine reported ERROR issues; they travel in the problem's `errors`. */
class ComputationHasErrorsException(
    val issues: List<ComputationIssue>,
) : ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, "computation_has_errors", "The calculation has errors")

internal fun upstreamUnavailable() =
    ProblemException(HttpStatus.BAD_GATEWAY, "upstream_unavailable", "The calculation is not available right now")

internal fun renderFailed() = ProblemException(HttpStatus.CONFLICT, "render_failed", "The form could not be rendered")
