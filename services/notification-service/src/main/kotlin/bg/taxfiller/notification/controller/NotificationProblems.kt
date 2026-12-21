package bg.taxfiller.notification.controller

import bg.taxfiller.notification.model.EmailPreferenceRejectedException
import bg.taxfiller.notification.model.EmailRequestRefusedException
import bg.taxfiller.notification.model.InvalidDeviceTokenException
import bg.taxfiller.notification.model.PreferenceRejectedException
import bg.taxfiller.notification.model.TokenKeyUnavailableException
import bg.taxfiller.web.Problem
import bg.taxfiller.web.RequestIdFilter
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

/** The domain's refusals of `/v1/notifications` requests as problem details, with codes only (never a token). */
@RestControllerAdvice
class NotificationProblems {
    @ExceptionHandler(PreferenceRejectedException::class)
    fun rejected(
        e: PreferenceRejectedException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> =
        respond(
            HttpStatus.BAD_REQUEST,
            "validation_failed",
            "Some fields are not valid",
            request,
            listOf(Problem.FieldError(e.field, e.code)),
        )

    /** A required query parameter that is missing (AF61: `audience` of the catalogue) is a field error, not a server error. */
    @ExceptionHandler(MissingServletRequestParameterException::class)
    fun missingParameter(
        e: MissingServletRequestParameterException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> =
        respond(
            HttpStatus.BAD_REQUEST,
            "validation_failed",
            "Some fields are not valid",
            request,
            listOf(Problem.FieldError(e.parameterName, "required")),
        )

    @ExceptionHandler(InvalidDeviceTokenException::class)
    fun invalidDevice(
        e: InvalidDeviceTokenException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> = respond(HttpStatus.BAD_REQUEST, e.code, "The device cannot be registered", request)

    @ExceptionHandler(TokenKeyUnavailableException::class)
    fun keyUnavailable(
        @Suppress("UNUSED_PARAMETER") e: TokenKeyUnavailableException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> =
        respond(HttpStatus.SERVICE_UNAVAILABLE, "push_unavailable", "Push notifications are not available", request)

    @ExceptionHandler(EmailRequestRefusedException::class)
    fun refused(
        e: EmailRequestRefusedException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> {
        val status = HttpStatus.valueOf(e.status)
        val errors = e.field?.let { listOf(Problem.FieldError(it, (e as? EmailPreferenceRejectedException)?.reason ?: e.code)) }
        return respond(status, e.code, "The request was refused", request, errors)
    }

    private fun respond(
        status: HttpStatus,
        code: String,
        title: String,
        request: HttpServletRequest,
        errors: List<Problem.FieldError>? = null,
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
