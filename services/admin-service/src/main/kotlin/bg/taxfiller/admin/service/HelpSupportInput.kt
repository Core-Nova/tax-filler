package bg.taxfiller.admin.service

import bg.taxfiller.admin.model.ArticleDraft
import bg.taxfiller.admin.model.ArticleText
import bg.taxfiller.admin.model.HelpLanguage
import bg.taxfiller.admin.model.SupportCategory
import bg.taxfiller.admin.model.SupportStatus
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * Checks what people and staff send for help articles and support requests; every failure is a 400 with its own code.
 * The problem never repeats the value: a message may hold personal data.
 */
class HelpSupportInput {
    fun language(value: String?): HelpLanguage {
        if (value.isNullOrBlank()) return HelpLanguage.BG
        return HelpLanguage.ofKey(value) ?: throw bad("invalid_language")
    }

    /** The title words of a search, trimmed; null when there are none. */
    fun titleWords(value: String?): String? {
        val words = value?.trim().orEmpty()
        if (words.length > MAX_QUERY) throw bad("invalid_query")
        return words.ifEmpty { null }
    }

    fun draft(draft: ArticleDraft): ArticleDraft {
        if (!SLUG.matches(draft.slug) || draft.slug.length > MAX_SLUG) throw bad("invalid_slug")
        language(draft.language.ifBlank { "-" })
        text(ArticleText(draft.category, draft.title, draft.body))
        return draft
    }

    fun text(text: ArticleText): ArticleText {
        if (!SLUG.matches(text.category) || text.category.length > MAX_CATEGORY) throw bad("invalid_category")
        if (text.title.isBlank() || text.title.length > MAX_TITLE) throw bad("invalid_title")
        if (text.body.isBlank() || text.body.length > MAX_BODY) throw bad("invalid_body")
        return ArticleText(text.category, text.title.trim(), text.body.trim())
    }

    fun category(value: String?): SupportCategory = value?.let(SupportCategory::ofKey) ?: throw bad("invalid_category")

    /** A request or reply text: 1 to 4000 characters after trimming. */
    fun message(value: String?): String {
        val text = value?.trim().orEmpty()
        if (text.isEmpty() || text.length > MAX_MESSAGE) throw bad("invalid_message")
        return text
    }

    fun status(value: String?): SupportStatus {
        if (value.isNullOrBlank()) return SupportStatus.OPEN
        return SupportStatus.ofKey(value) ?: throw bad("invalid_status")
    }

    /** A path id that is not a UUID names no record: 404 with the record's own code. */
    fun id(
        value: String,
        notFoundCode: String,
    ): UUID =
        try {
            UUID.fromString(value)
        } catch (_: IllegalArgumentException) {
            throw ProblemException(HttpStatus.NOT_FOUND, notFoundCode, "Not found")
        }

    private fun bad(code: String) = ProblemException(HttpStatus.BAD_REQUEST, code, "Invalid request")

    companion object {
        val SLUG = Regex("^[a-z0-9]+(-[a-z0-9]+)*$")
        const val MAX_SLUG = 80
        const val MAX_CATEGORY = 40
        const val MAX_TITLE = 200
        const val MAX_BODY = 20000
        const val MAX_MESSAGE = 4000
        const val MAX_QUERY = 100
    }
}
