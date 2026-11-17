package bg.taxfiller.submission.controller

import bg.taxfiller.submission.service.ComputationHasErrorsException
import bg.taxfiller.web.Problem
import bg.taxfiller.web.RequestIdFilter
import jakarta.servlet.http.HttpServletRequest
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

/**
 * Problems the shared handler in libs/web does not shape: the 422 with its `errors` list and bad query
 * parameters (400 instead of the shared catch-all 500). Runs before the shared handler.
 */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
class SubmissionProblemAdvice {
    @ExceptionHandler(ComputationHasErrorsException::class)
    fun computationErrors(
        e: ComputationHasErrorsException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> =
        respond(
            HttpStatus.UNPROCESSABLE_ENTITY,
            e.code,
            e.title,
            request,
            e.issues.map { Problem.FieldError(it.field, it.code) },
        )

    @ExceptionHandler(MissingServletRequestParameterException::class, MethodArgumentTypeMismatchException::class)
    fun badParameter(request: HttpServletRequest): ResponseEntity<Problem> =
        respond(HttpStatus.BAD_REQUEST, "validation_failed", "Some fields are not valid", request, null)

    private fun respond(
        status: HttpStatus,
        code: String,
        title: String,
        request: HttpServletRequest,
        errors: List<Problem.FieldError>?,
    ): ResponseEntity<Problem> =
        ResponseEntity
            .status(status)
            .contentType(MediaType.APPLICATION_PROBLEM_JSON)
            .body(
                Problem(
                    type = "https://taxfiller.example/problems/$code",
                    title = title,
                    status = status.value(),
                    code = code,
                    requestId = request.getAttribute(RequestIdFilter.ATTRIBUTE) as? String,
                    errors = errors,
                ),
            )
}
