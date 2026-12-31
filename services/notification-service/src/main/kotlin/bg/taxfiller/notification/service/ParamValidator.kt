package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.EmailTemplate
import bg.taxfiller.notification.model.ParamKind
import bg.taxfiller.notification.model.ParamSpec
import bg.taxfiller.notification.model.RefusalCode
import bg.taxfiller.notification.model.RefusedException
import java.net.URI
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException

/**
 * Checks request parameters against the template's allowed list and kind, and returns the values
 * to print. Anything outside the [ParamKind]s is refused, which keeps amounts, identifiers and tax data out of email by
 * construction.
 */
class ParamValidator(
    private val allowedLinkHosts: Set<String>,
) {
    fun validate(
        template: EmailTemplate,
        params: Map<String, String>,
    ): Map<String, String> {
        if (params.keys.any { it !in template.params }) throw RefusedException(RefusalCode.PARAM_NOT_ALLOWED)
        if (template.params.values.any { !it.optional && it.name !in params }) throw RefusedException(RefusalCode.PARAM_MISSING)
        val groups =
            template.params.values
                .filter { it.optional }
                .groupBy { it.group }
                .values
        if (groups.any { group -> group.any { it.name in params } && group.any { it.name !in params } }) {
            // the optional params of a group come together (V15): one without the others would print half a sentence
            throw RefusedException(RefusalCode.PARAM_MISSING)
        }
        return template.params.filterKeys { it in params }.mapValues { (name, spec) -> normalise(spec, params.getValue(name)) }
    }

    private fun normalise(
        spec: ParamSpec,
        value: String,
    ): String =
        when (spec.kind) {
            ParamKind.LINK -> value.takeIf(::isAllowedLink)
            ParamKind.FIRST_NAME -> value.trim().takeIf { FIRST_NAME.matches(it) }
            ParamKind.DATE -> formatDate(value)
            ParamKind.COUNTS -> value.takeIf(::isCounts)
            ParamKind.CODE -> value.takeIf { CODE.matches(it) }
            ParamKind.VERSION -> value.takeIf { VERSION.matches(it) }
            ParamKind.TIME -> value.takeIf { TIME.matches(it) }
            ParamKind.PERSON_NAME -> value.trim().takeIf { PERSON_NAME.matches(it) }
            ParamKind.PLAN_KEY -> value.takeIf { PLAN_KEY.matches(it) }
            ParamKind.PLAN_TEXT -> value.takeIf { matches(it, PLAN_TEXT, MAX_PLAN_TEXT) }
            ParamKind.EMAIL -> value.takeIf { matches(it, EMAIL, MAX_EMAIL) }
        } ?: throw RefusedException(RefusalCode.PARAM_INVALID)

    private fun matches(
        value: String,
        shape: Regex,
        longest: Int,
    ): Boolean = value.length <= longest && shape.matches(value)

    private fun isAllowedLink(value: String): Boolean {
        if (value.length > MAX_LINK || !SAFE_LINK.matches(value)) return false
        val uri = runCatching { URI(value) }.getOrNull() ?: return false
        if (uri.scheme !in setOf("http", "https") || uri.userInfo != null) return false
        val host = uri.host?.lowercase() ?: return false
        return allowedLinkHosts.isEmpty() || host in allowedLinkHosts
    }

    /** At most [MAX_COUNT_LINES] lines of a count of up to four digits, a tab and a short label of letters, digits and plain punctuation. */
    private fun isCounts(value: String): Boolean {
        val lines = value.split('\n')
        return value.length <= MAX_COUNTS && lines.size in 1..MAX_COUNT_LINES && lines.all { COUNT_LINE.matches(it) }
    }

    private fun formatDate(value: String): String? =
        try {
            LocalDate.parse(value).format(DISPLAY_DATE)
        } catch (_: DateTimeParseException) {
            null
        }

    private companion object {
        const val MAX_LINK = 2048
        const val MAX_EMAIL = 254
        const val MAX_PLAN_TEXT = 2000
        const val MAX_COUNTS = 4000
        const val MAX_COUNT_LINES = 60
        val COUNT_LINE = Regex("^[0-9]{1,4}\t[\\p{L}\\p{N}][\\p{L}\\p{N} ,.'()/:-]{0,79}$")
        val SAFE_LINK = Regex("^[A-Za-z0-9\\-._~:/?#\\[\\]@!$&()*+,;=%]+$")
        val CODE = Regex("^[0-9]{6,8}$")
        val VERSION = Regex("^[A-Za-z0-9][A-Za-z0-9.\\-]{0,31}$")
        val FIRST_NAME = Regex("^\\p{L}[\\p{L} '.\\-]{0,59}$")
        val TIME = Regex("^([01][0-9]|2[0-3]):[0-5][0-9]$")

        // what billing-service takes as the name in a withdrawal statement (PlanPurchaseRules), so no receipt is refused
        val PERSON_NAME = Regex("^\\p{L}[\\p{L}\\p{M} .'’\\-]{0,119}$")
        val PLAN_KEY = Regex("^[a-z0-9][a-z0-9_\\-]{0,59}$")

        // what billing-service's catalogue takes (PlanCatalogueLoader), so no confirmation is refused; + starts a telephone number
        val PLAN_TEXT = Regex("^\\+?[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N} ,.;:()„“”\"'’&/+№%–-]*$")
        val EMAIL = Regex("^[^\\s@<>]+@[^\\s@<>]+$")
        val DISPLAY_DATE: DateTimeFormatter = DateTimeFormatter.ofPattern("dd.MM.yyyy")
    }
}
