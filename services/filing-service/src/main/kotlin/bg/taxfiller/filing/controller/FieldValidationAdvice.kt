package bg.taxfiller.filing.controller

import bg.taxfiller.filing.service.FieldValidationException
import bg.taxfiller.web.Problem
import bg.taxfiller.web.RequestIdFilter
import jakarta.servlet.http.HttpServletRequest
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

/**
 * Answers a details request with field errors as `validation_failed` problem+json with `errors[{field, code}]`.
 * Runs before the shared handler, which would otherwise take every exception.
 */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
class FieldValidationAdvice {
    @ExceptionHandler(FieldValidationException::class)
    fun handle(
        e: FieldValidationException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> =
        ResponseEntity
            .status(HttpStatus.BAD_REQUEST)
            .contentType(MediaType.APPLICATION_PROBLEM_JSON)
            .body(
                Problem(
                    type = "https://taxfiller.example/problems/validation_failed",
                    title = "Some fields are not valid",
                    status = HttpStatus.BAD_REQUEST.value(),
                    code = "validation_failed",
                    requestId = request.getAttribute(RequestIdFilter.ATTRIBUTE) as? String,
                    errors = e.errors,
                ),
            )
}
