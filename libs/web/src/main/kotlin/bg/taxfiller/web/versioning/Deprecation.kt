package bg.taxfiller.web.versioning

import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.core.annotation.AnnotatedElementUtils
import org.springframework.web.method.HandlerMethod
import org.springframework.web.servlet.HandlerInterceptor
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Marks an endpoint (or every endpoint of a controller) as deprecated (PV14). Responses then carry
 * `Deprecation: @<unix seconds of since>` (RFC 9745), `Sunset: <HTTP date>` (RFC 8594) and, when [successor] is
 * given, `Link: <successor>; rel="successor-version"`. Dates are ISO (`2027-06-30`); the sunset is the end of that day, UTC.
 */
@Target(AnnotationTarget.FUNCTION, AnnotationTarget.CLASS)
@Retention(AnnotationRetention.RUNTIME)
annotation class DeprecatedEndpoint(
    val since: String,
    val sunset: String,
    val successor: String = "",
)

/** The headers of a deprecation notice; pure, so services and tests can use it without Spring. */
object DeprecationHeaders {
    const val DEPRECATION = "Deprecation"
    const val SUNSET = "Sunset"
    const val LINK = "Link"

    /** Header name to value for a deprecation since [since] with removal at the end of [sunset]. */
    fun of(
        since: LocalDate,
        sunset: LocalDate,
        successor: String? = null,
    ): Map<String, String> {
        require(!sunset.isBefore(since)) { "sunset $sunset is before deprecation $since" }
        val headers = linkedMapOf<String, String>()
        headers[DEPRECATION] = "@" + since.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        val end = sunset.plusDays(1).atStartOfDay(ZoneOffset.UTC).minusSeconds(1)
        headers[SUNSET] = DateTimeFormatter.RFC_1123_DATE_TIME.format(end)
        if (!successor.isNullOrBlank()) headers[LINK] = "<$successor>; rel=\"successor-version\""
        return headers
    }

    /** True when [now] is after the sunset day: the endpoint may be removed. */
    fun isPastSunset(
        sunset: LocalDate,
        now: Instant,
    ): Boolean = now.atOffset(ZoneOffset.UTC).toLocalDate().isAfter(sunset)
}

/** Adds the deprecation headers to the response of every handler marked [DeprecatedEndpoint]. */
class DeprecationInterceptor : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val notice = (handler as? HandlerMethod)?.let(::noticeOf) ?: return true
        val headers =
            DeprecationHeaders.of(LocalDate.parse(notice.since), LocalDate.parse(notice.sunset), notice.successor)
        headers.forEach { (name, value) -> response.addHeader(name, value) }
        return true
    }

    private fun noticeOf(handler: HandlerMethod): DeprecatedEndpoint? =
        AnnotatedElementUtils.findMergedAnnotation(handler.method, DeprecatedEndpoint::class.java)
            ?: AnnotatedElementUtils.findMergedAnnotation(handler.beanType, DeprecatedEndpoint::class.java)
}
