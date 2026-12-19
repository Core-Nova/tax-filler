package bg.taxfiller.web.errors

import com.fasterxml.jackson.databind.ObjectMapper

/** One personal-data pattern of the log pipeline: `regex` has exactly one capture group, the part that is replaced. */
data class RedactionPattern(
    val kind: String,
    val regex: String,
    val replace: String,
)

/**
 * The log pipeline's pattern list (Y13). The source is deploy/platform/monitoring/log-patterns.json (owned by
 * scripts/log-pii-patterns.mjs); this library ships a copy at [RESOURCE] because the service images are built without
 * the deploy folder. `LogPatternsCopyTest` fails when the copy differs from the source; `.\gradlew.bat
 * :libs:web:syncLogPatterns` refreshes it.
 */
object LogPatterns {
    const val RESOURCE = "taxfiller/errors/log-patterns.json"

    /** Reads the shipped list; throws when it is missing or holds no patterns. */
    fun fromClasspath(): List<RedactionPattern> {
        val stream =
            LogPatterns::class.java.classLoader.getResourceAsStream(RESOURCE)
                ?: throw IllegalStateException("$RESOURCE is not on the class path")
        return stream.use { parse(String(it.readAllBytes(), Charsets.UTF_8)) }
    }

    fun parse(json: String): List<RedactionPattern> {
        val patterns =
            ObjectMapper().readTree(json).path("patterns").map {
                RedactionPattern(it.path("kind").asText(), it.path("regex").asText(), it.path("replace").asText())
            }
        check(patterns.isNotEmpty()) { "no redaction patterns" }
        return patterns
    }
}

/**
 * OP01c: scrubs an error report before it leaves the process, with the guarantees of the BFF's scrubber
 * (apps/bff/src/services/errorScrubber.ts):
 *
 * 1. The SAME patterns the log pipeline masks ([LogPatterns]), applied as scripts/log-pii-patterns.mjs `maskLine`
 *    applies them: in order, the capture group of each match replaced.
 * 2. Stricter rules of its own, because an error message is free text: two or more capitalised words in a row (a
 *    name), any Cyrillic word, UUIDs and runs of 6 or more digits; text cut to 500 characters; at most 20 scalar extras.
 * 3. A final check: the serialised event must match none of the shared patterns, else it is dropped.
 *
 * Any exception while scrubbing drops the event too ([event] answers null). JDK 19 and later match `\b` on ASCII word
 * characters as JavaScript and RE2 do, so the expressions mean the same here as in Alloy and in the BFF.
 */
class ErrorScrubber(
    patterns: List<RedactionPattern>,
    private val json: ObjectMapper,
) {
    /** The compiled shared patterns, or null when one does not compile (then every event is dropped). */
    private val compiled: List<Pair<Regex, String>>? =
        runCatching { patterns.map { Regex(it.regex) to it.replace } }.getOrNull()

    /** Only the shared patterns, exactly as the log pipeline masks a line. */
    fun shared(value: String): String {
        val rules = compiled ?: throw IllegalStateException("redaction patterns do not compile")
        return rules.fold(value) { text, (regex, replace) -> maskGroup(text, regex, replace) }
    }

    /** The shared patterns (as the logs), then the reporter's own rules; cut to 500 characters. */
    fun text(value: String): String {
        val masked = OWN_RULES.fold(shared(value)) { text, (regex, replace) -> regex.replace(text, replace) }
        return if (masked.length > MAX_TEXT) masked.take(MAX_TEXT) + "..." else masked
    }

    /** Scalar extras only, at most 20, keys and string values scrubbed; objects, lists and odd numbers are left out. */
    fun extra(values: Map<String, Any?>): Map<String, Any> {
        val out = linkedMapOf<String, Any>()
        values.entries.take(MAX_EXTRA_KEYS).forEach { (key, value) ->
            scalar(value)?.let { out[text(key)] = it }
        }
        return out
    }

    /** True when the serialised event still matches a shared pattern (then it must not be sent). */
    fun leaks(serialised: String): Boolean {
        val rules = compiled ?: return true
        return rules.any { (regex, _) -> regex.containsMatchIn(serialised) }
    }

    /** The body to send: the event with every free-text field scrubbed, or null when scrubbing failed or anything still matches. */
    fun event(event: ErrorEvent): String? =
        runCatching {
            val scrubbed =
                event.copy(
                    tags = event.tags.mapValues { (_, v) -> text(v) },
                    exception = ExceptionValues(event.exception.values.map { it.copy(type = text(it.type), value = text(it.value)) }),
                    extra = extra(event.extra),
                )
            json.writeValueAsString(scrubbed).takeUnless { leaks(it) }
        }.getOrNull()

    private fun scalar(value: Any?): Any? =
        when (value) {
            is String -> text(value)
            is Boolean, is Int, is Long, is Short, is Byte -> value
            is Double -> value.takeIf { it.isFinite() }
            is Float -> value.takeIf { it.isFinite() }
            else -> null
        }

    private fun maskGroup(
        text: String,
        regex: Regex,
        replace: String,
    ): String =
        regex.replace(text) { match ->
            val group = match.groups[1] ?: return@replace match.value
            val start = group.range.first - match.range.first
            match.value.replaceRange(start, start + group.value.length, replace)
        }

    companion object {
        const val MAX_TEXT = 500
        const val MAX_EXTRA_KEYS = 20

        private val OWN_RULES: List<Pair<Regex, String>> =
            listOf(
                // a name: two or more capitalised words (Latin or Cyrillic) in a row
                Regex("(?<!\\p{L})\\p{Lu}\\p{Ll}+(?:[ \\t]+\\p{Lu}\\p{Ll}+)+(?!\\p{L})") to "[name]",
                // any Cyrillic word: free text typed by a person (addresses, names, notes)
                Regex("\\p{IsCyrillic}+") to "[text]",
                Regex("(?i)\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b") to "[id]",
                Regex("\\d{6,}") to "[number]",
            )
    }
}
