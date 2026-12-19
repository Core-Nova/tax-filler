package bg.taxfiller.web.errors

import bg.taxfiller.web.RequestIdFilter
import jakarta.servlet.http.HttpServletRequest
import org.springframework.web.ErrorResponse
import org.springframework.web.servlet.HandlerMapping

/**
 * OP01c: the exceptions that reach the shared catch-all but are not ours to report: a request Spring refused (any
 * `ErrorResponse` with a 4xx status, a type mismatch, a failed binding or bean validation), an authorization denial, a
 * caller that went away, and an upstream service that failed or did not answer (502/504 territory: the failing service
 * reports its own error). `ProblemException`s never get here: the problem handler answers them without reporting.
 */
object ExpectedErrors {
    private val EXPECTED_CLASSES =
        setOf(
            "org.springframework.beans.TypeMismatchException",
            "org.springframework.validation.BindException",
            "org.springframework.http.converter.HttpMessageNotReadableException",
            "jakarta.validation.ValidationException",
            "org.springframework.security.access.AccessDeniedException",
            "org.springframework.security.core.AuthenticationException",
            "org.springframework.web.context.request.async.AsyncRequestNotUsableException",
            "org.apache.catalina.connector.ClientAbortException",
            "org.springframework.web.client.HttpServerErrorException",
            "org.springframework.web.client.ResourceAccessException",
        )

    fun isExpected(error: Throwable): Boolean {
        if (error is ErrorResponse && error.statusCode.value() < SERVER_ERROR) return true
        return generateSequence<Class<*>>(error.javaClass) { it.superclass }.any { it.name in EXPECTED_CLASSES }
    }

    private const val SERVER_ERROR = 500
}

/** The context of a request as the reporter may see it: route template, method, request id. Never the URL. */
object RequestErrorContext {
    private val METHODS = setOf("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")

    fun of(request: HttpServletRequest): ErrorContext =
        ErrorContext(
            kind = ErrorKind.REQUEST,
            route = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE) as? String,
            method = request.method?.uppercase()?.let { if (it in METHODS) it else "OTHER" },
            requestId = request.getAttribute(RequestIdFilter.ATTRIBUTE) as? String,
        )
}
