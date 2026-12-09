package bg.taxfiller.conversation.controller

import bg.taxfiller.web.Problem
import bg.taxfiller.web.RequestIdFilter
import jakarta.servlet.http.HttpServletRequest
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.validation.BindException
import org.springframework.web.HttpMediaTypeNotSupportedException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

/**
 * Request shapes Spring refuses before a handler runs: a query value of the wrong type (`limit=x`, a `client` that is
 * not a UUID) is 400 `validation_failed` naming the parameter, a body that is not JSON 415. Ahead of the shared
 * handler, whose catch-all would answer 500.
 */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
class RequestProblems {
    @ExceptionHandler(MethodArgumentTypeMismatchException::class)
    fun mismatch(
        e: MethodArgumentTypeMismatchException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> = invalid(listOf(Problem.FieldError(e.name, "invalid")), request)

    @ExceptionHandler(BindException::class)
    fun binding(
        e: BindException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> = invalid(e.bindingResult.fieldErrors.map { Problem.FieldError(it.field, it.code ?: "invalid") }, request)

    @ExceptionHandler(HttpMediaTypeNotSupportedException::class)
    fun mediaType(
        @Suppress("UNUSED_PARAMETER") e: HttpMediaTypeNotSupportedException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> =
        problem(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "unsupported_media_type", "Send JSON or a JSON merge patch", null, request)

    private fun invalid(
        errors: List<Problem.FieldError>,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> = problem(HttpStatus.BAD_REQUEST, "validation_failed", "Some fields are not valid", errors, request)

    private fun problem(
        status: HttpStatus,
        code: String,
        title: String,
        errors: List<Problem.FieldError>?,
        request: HttpServletRequest,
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
