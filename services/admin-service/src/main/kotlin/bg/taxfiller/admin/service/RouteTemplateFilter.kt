package bg.taxfiller.admin.service

import bg.taxfiller.admin.model.RouteViews

/**
 * Second line of defence for OP03: the app is to send route templates only (`/cases/[id]`), but whatever Umami holds
 * is checked again before it reaches the admin panel. A path whose segments are not all lower-case words or
 * placeholders (`[id]`, `:id`) is counted under [OTHER], never shown: that drops ids, numbers, EGNs, e-mail addresses
 * and anything else that slipped through. Query strings and fragments are cut off first.
 */
class RouteTemplateFilter(
    private val limit: Int = DEFAULT_LIMIT,
) {
    /** The paths as templates, merged and summed, most viewed first, at most [limit] rows (OTHER included). */
    fun topRoutes(paths: List<RouteViews>): List<RouteViews> {
        val sums = linkedMapOf<String, Long>()
        paths.filter { it.views > 0 }.forEach { sums.merge(template(it.route), it.views, Long::plus) }
        return sums.entries
            .sortedWith(compareByDescending<Map.Entry<String, Long>> { it.value }.thenBy { it.key })
            .take(limit)
            .map { RouteViews(it.key, it.value) }
    }

    /** The path as a safe template, or [OTHER]. */
    fun template(path: String): String {
        val bare = path.substringBefore('?').substringBefore('#')
        if (!bare.startsWith('/') || bare.length > MAX_LENGTH) return OTHER
        val trimmed = if (bare.length > 1) bare.trimEnd('/') else bare
        if (trimmed == "/") return trimmed
        val segments = trimmed.substring(1).split('/')
        return if (segments.all(::safeSegment)) trimmed else OTHER
    }

    private fun safeSegment(segment: String): Boolean = WORD.matches(segment) || BRACKET.matches(segment) || COLON.matches(segment)

    companion object {
        /** Every path that is not a clean template is counted here. */
        const val OTHER = "(other)"
        const val DEFAULT_LIMIT = 10
        private const val MAX_LENGTH = 120
        private val WORD = Regex("^[a-z]+(-[a-z]+)*$")
        private val BRACKET = Regex("^\\[(\\.\\.\\.)?[a-zA-Z]+]$")
        private val COLON = Regex("^:[a-zA-Z]+$")
    }
}
