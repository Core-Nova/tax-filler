package bg.taxfiller.identity.model

/** Reduces a User-Agent header to a coarse "Browser on System" label; the raw header is never stored. */
object UserAgentSummary {
    private const val MAX_INPUT = 512

    // order matters: Edge and Opera also say Chrome, Chrome also says Safari
    private val BROWSERS =
        listOf(
            "Edg/" to "Edge",
            "OPR/" to "Opera",
            "Firefox/" to "Firefox",
            "Chrome/" to "Chrome",
            "CriOS/" to "Chrome",
            "Safari/" to "Safari",
        )

    // iPhone and iPad user agents say "like Mac OS X", Android ones say "Linux"
    private val SYSTEMS =
        listOf(
            "Android" to "Android",
            "iPhone" to "iOS",
            "iPad" to "iOS",
            "Windows" to "Windows",
            "Mac OS X" to "macOS",
            "CrOS" to "ChromeOS",
            "Linux" to "Linux",
        )

    fun summarize(userAgent: String?): String? {
        val ua = userAgent?.take(MAX_INPUT)?.takeIf { it.isNotBlank() } ?: return null
        val browser = BROWSERS.firstOrNull { ua.contains(it.first) }?.second
        val system = SYSTEMS.firstOrNull { ua.contains(it.first) }?.second
        return when {
            browser != null && system != null -> "$browser on $system"
            browser != null -> browser
            system != null -> system
            else -> "Other device"
        }
    }
}
