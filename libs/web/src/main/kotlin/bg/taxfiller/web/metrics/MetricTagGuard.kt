package bg.taxfiller.web.metrics

import io.micrometer.core.instrument.Meter
import io.micrometer.core.instrument.Tag
import io.micrometer.core.instrument.config.MeterFilter

/**
 * Y12: keeps personal data and unbounded values out of every meter's tags before a registry sees them.
 *
 * - `uri` of the HTTP server meters (`http.server.requests*`): Spring records the route template (`/v1/cases/{id}`) and
 *   fixed words for the rest (`NOT_FOUND`, `UNKNOWN`, `REDIRECTION`, `root`). A value that is neither collapses to
 *   `UNKNOWN`, and a literal segment of a template that looks like an id becomes `{}` (see [UriTags]).
 * - `uri` of the HTTP client meters (`http.client.requests*`): kept only when the caller used a real template (it holds
 *   a `{`), sanitised the same way; a URL built by string concatenation (which may carry an id) becomes `none`.
 * - `method`: one of the HTTP methods, else `OTHER` (a client may send any token).
 * - Any tag of any meter whose value looks like an e-mail address, a UUID or a long number (an id, a personal number)
 *   is replaced by `redacted`.
 */
class MetricTagGuard : MeterFilter {
    override fun map(id: Meter.Id): Meter.Id {
        val kind = kindOf(id.name)
        val tags = id.tags
        val guarded = tags.map { guard(kind, it) }
        return if (guarded == tags) id else id.replaceTags(guarded)
    }

    private fun guard(
        kind: HttpKind,
        tag: Tag,
    ): Tag {
        val value =
            when {
                kind == HttpKind.SERVER && tag.key == URI -> UriTags.server(tag.value)
                kind == HttpKind.CLIENT && tag.key == URI -> UriTags.client(tag.value)
                kind != HttpKind.NONE && tag.key == METHOD -> method(tag.value)
                else -> tag.value
            }
        val safe = if (PersonalValues.looksPersonal(value)) REDACTED else value
        return if (safe == tag.value) tag else Tag.of(tag.key, safe)
    }

    private fun method(value: String): String = if (value.uppercase() in METHODS) value.uppercase() else OTHER

    private enum class HttpKind { SERVER, CLIENT, NONE }

    private fun kindOf(name: String): HttpKind =
        when {
            name.startsWith(SERVER_METER) -> HttpKind.SERVER
            name.startsWith(CLIENT_METER) -> HttpKind.CLIENT
            else -> HttpKind.NONE
        }

    companion object {
        const val SERVER_METER = "http.server.requests"
        const val CLIENT_METER = "http.client.requests"
        const val URI = "uri"
        const val METHOD = "method"
        const val OTHER = "OTHER"
        const val REDACTED = "redacted"
        val METHODS = setOf("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "TRACE")
    }
}

/** The `uri` tag rules of [MetricTagGuard]. */
object UriTags {
    /** Spring's words for a request without a matched route. */
    val FIXED = setOf("NOT_FOUND", "UNKNOWN", "REDIRECTION", "root", "none")
    const val UNKNOWN = "UNKNOWN"
    const val NONE = "none"
    const val ID_SEGMENT = "{}"
    private const val MAX_SEGMENT = 40

    /** A literal path segment that cannot be an id: letters, `_`, `-`, at most two trailing digits (`v1`, `oauth2`). */
    private val WORD = Regex("^\\.?[A-Za-z][A-Za-z_-]*[0-9]{0,2}$")

    fun server(value: String): String =
        when {
            value in FIXED -> value
            value.startsWith("/") -> template(value)
            else -> UNKNOWN
        }

    fun client(value: String): String =
        when {
            value in FIXED -> value
            !value.contains('{') -> NONE
            else -> template(value.substringBefore('?'))
        }

    /** Keeps placeholders, wildcards and word segments; any other segment becomes `{}`. */
    fun template(path: String): String =
        path.split('/').joinToString("/") { segment ->
            if (segment.isEmpty() || isPlaceholder(segment) || isWord(segment)) segment else ID_SEGMENT
        }

    private fun isPlaceholder(segment: String): Boolean =
        (segment.startsWith('{') && segment.endsWith('}')) || segment == "*" || segment == "**"

    private fun isWord(segment: String): Boolean = segment.length <= MAX_SEGMENT && WORD.matches(segment)
}

/** Values no tag may hold: e-mail addresses, UUIDs, runs of six or more digits (ids, personal numbers, IBAN parts). */
object PersonalValues {
    private val EMAIL = Regex("[^\\s@]+@[^\\s@]+\\.[A-Za-z]{2,}")
    private val UUID = Regex("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
    private val LONG_NUMBER = Regex("[0-9]{6,}")

    fun looksPersonal(value: String): Boolean =
        EMAIL.containsMatchIn(value) || UUID.containsMatchIn(value) || LONG_NUMBER.containsMatchIn(value)
}
