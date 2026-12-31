package bg.taxfiller.web

import bg.taxfiller.common.ErasedScope
import bg.taxfiller.security.InvalidTokenException
import bg.taxfiller.web.errors.ErrorReporter
import bg.taxfiller.web.errors.ExpectedErrors
import bg.taxfiller.web.errors.NoErrorReporter
import bg.taxfiller.web.errors.RequestErrorContext
import com.fasterxml.jackson.annotation.JsonAnyGetter
import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.ErrorResponse
import org.springframework.web.HttpRequestMethodNotSupportedException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException
import org.springframework.web.servlet.NoHandlerFoundException
import org.springframework.web.servlet.resource.NoResourceFoundException

/**
 * Error body in the problem-details format (RFC 9457). [code] is stable and machine-readable;
 * clients map it to localized text. Nothing internal is ever placed in [detail].
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class Problem(
    val type: String,
    val title: String,
    val status: Int,
    val code: String,
    val detail: String? = null,
    val requestId: String? = null,
    val errors: List<FieldError>? = null,
    /** Extension members of one problem type (a 409's `lockReason`, `currentVersion`, `reason`), written at the top level. */
    @get:JsonAnyGetter val extensions: Map<String, Any> = emptyMap(),
) {
    data class FieldError(
        val field: String,
        val code: String,
    )
}

/** Throw from anywhere in a service to return a problem response. */
open class ProblemException(
    val status: HttpStatus,
    val code: String,
    val title: String,
    val detail: String? = null,
    /** Extension members of the problem body (codes and numbers only, never personal data). */
    val extensions: Map<String, Any> = emptyMap(),
) : RuntimeException("$code: $title")

class NotFoundException(
    code: String = "not_found",
) : ProblemException(HttpStatus.NOT_FOUND, code, "Not found")

class ForbiddenException(
    code: String = "forbidden",
) : ProblemException(HttpStatus.FORBIDDEN, code, "Not allowed")

class ConflictException(
    code: String,
    title: String = "Conflict",
) : ProblemException(HttpStatus.CONFLICT, code, title)

/**
 * 503 `audit_unavailable`: the decision record of a staff member's or a delegate's request could not be written, so
 * the request is refused rather than run unaudited (PV08). Not a deny reason; the client asks to try again shortly.
 */
class AuditUnavailableException : ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "audit_unavailable", "Try again shortly")

class UnauthorizedException(
    code: String = "unauthenticated",
) : ProblemException(HttpStatus.UNAUTHORIZED, code, "Sign in required")

/**
 * The shared problem responses. An unexpected error (the catch-all 500) is also handed to the [ErrorReporter] (OP01c),
 * which never throws and never waits for the network, so the response is the same with or without it.
 */
@RestControllerAdvice
class ProblemHandler(
    private val reporter: ErrorReporter = NoErrorReporter,
) {
    private val log = LoggerFactory.getLogger(ProblemHandler::class.java)

    @ExceptionHandler(ProblemException::class)
    fun handle(
        e: ProblemException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> = withExtensions(respond(e.status, e.code, e.title, e.detail, request), e.extensions)

    private fun withExtensions(
        response: ResponseEntity<Problem>,
        extensions: Map<String, Any>,
    ): ResponseEntity<Problem> {
        val body = response.body
        if (extensions.isEmpty() || body == null) return response
        return ResponseEntity(body.copy(extensions = extensions), response.headers, response.statusCode)
    }

    @ExceptionHandler(InvalidTokenException::class)
    fun handle(
        @Suppress("UNUSED_PARAMETER") e: InvalidTokenException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> = respond(HttpStatus.UNAUTHORIZED, "invalid_token", "Sign in required", null, request)

    @ExceptionHandler(MethodArgumentNotValidException::class)
    fun handle(
        e: MethodArgumentNotValidException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> {
        val errors = e.bindingResult.fieldErrors.map { Problem.FieldError(it.field, it.code ?: "invalid") }
        val response = respond(HttpStatus.BAD_REQUEST, "validation_failed", "Some fields are not valid", null, request)
        return ResponseEntity(response.body?.copy(errors = errors), response.headers, response.statusCode)
    }

    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun handle(
        @Suppress("UNUSED_PARAMETER") e: HttpMessageNotReadableException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> = respond(HttpStatus.BAD_REQUEST, "malformed_request", "The request could not be read", null, request)

    /** No such path: the second exception is thrown where static resources are switched off. */
    @ExceptionHandler(NoResourceFoundException::class, NoHandlerFoundException::class)
    fun handleUnknownPath(request: HttpServletRequest): ResponseEntity<Problem> =
        respond(HttpStatus.NOT_FOUND, "not_found", "Not found", null, request)

    @ExceptionHandler(HttpRequestMethodNotSupportedException::class)
    fun handle(
        @Suppress("UNUSED_PARAMETER") e: HttpRequestMethodNotSupportedException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> = respond(HttpStatus.METHOD_NOT_ALLOWED, "method_not_allowed", "Method not allowed", null, request)

    /** A path or query value of the wrong type (`limit=x`, an id that is not a UUID): the parameter is named, never its value. */
    @ExceptionHandler(MethodArgumentTypeMismatchException::class)
    fun handle(
        e: MethodArgumentTypeMismatchException,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> {
        val response = respond(HttpStatus.BAD_REQUEST, "validation_failed", "Some fields are not valid", null, request)
        val errors = listOf(Problem.FieldError(e.name, "invalid"))
        return ResponseEntity(response.body?.copy(errors = errors), response.headers, response.statusCode)
    }

    /**
     * Everything else. What Spring itself refuses before a handler runs (a parameter that is missing, a body or an answer
     * of another media type) says so by its 4xx status and is the caller's to correct, not an error of the service.
     */
    @ExceptionHandler(Exception::class)
    fun handleUnexpected(
        e: Exception,
        request: HttpServletRequest,
    ): ResponseEntity<Problem> {
        val refused = (e as? ErrorResponse)?.let { HttpStatus.resolve(it.statusCode.value()) }?.takeIf { it.is4xxClientError }
        if (refused != null) {
            val (code, title) = REFUSED[refused] ?: OTHER_REFUSAL
            return respond(refused, code, title, null, request)
        }
        // V48: the record's firm or client group was deleted while the request was under way
        if (ErasedScope.causes(e)) return handleUnknownPath(request)
        // the cause is logged with the request id; the caller learns nothing about internals
        log.error("unexpected error on {} {}", request.method, request.requestURI, e)
        report(e, request)
        return respond(HttpStatus.INTERNAL_SERVER_ERROR, "internal_error", "Something went wrong", null, request)
    }

    /** OP01c: only unexpected errors; a broken reporter cannot change the answer. */
    private fun report(
        e: Exception,
        request: HttpServletRequest,
    ) {
        runCatching { if (!ExpectedErrors.isExpected(e)) reporter.report(e, RequestErrorContext.of(request)) }
    }

    private companion object {
        /** Code and title of what Spring refuses, by status. */
        val REFUSED =
            mapOf(
                HttpStatus.BAD_REQUEST to ("validation_failed" to "Some fields are not valid"),
                HttpStatus.NOT_ACCEPTABLE to ("not_acceptable" to "The answer has no such format"),
                HttpStatus.PAYLOAD_TOO_LARGE to ("payload_too_large" to "The request is too large"),
                HttpStatus.UNSUPPORTED_MEDIA_TYPE to ("unsupported_media_type" to "The request has another format"),
            )
        val OTHER_REFUSAL = "request_refused" to "The request was refused"
    }

    private fun respond(
        status: HttpStatus,
        code: String,
        title: String,
        detail: String?,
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
                    detail = detail,
                    requestId = request.getAttribute(RequestIdFilter.ATTRIBUTE) as? String,
                ),
            )
}
