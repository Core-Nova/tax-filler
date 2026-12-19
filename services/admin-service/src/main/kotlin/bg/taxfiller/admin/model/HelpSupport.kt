package bg.taxfiller.admin.model

import java.time.Instant
import java.util.UUID

/** Languages the help articles are written in; the key is the one in the table and the API. */
enum class HelpLanguage(
    val key: String,
) {
    BG("bg"),
    EN("en"),
    ;

    companion object {
        fun ofKey(key: String): HelpLanguage? = entries.firstOrNull { it.key == key }
    }
}

/** Whether the app shows an article. */
enum class ArticleStatus(
    val key: String,
) {
    DRAFT("draft"),
    PUBLISHED("published"),
    ;

    companion object {
        fun ofKey(key: String): ArticleStatus = entries.first { it.key == key }
    }
}

/** One help article in one language (OP08). The body is plain text. */
data class HelpArticle(
    val id: UUID,
    val slug: String,
    val language: HelpLanguage,
    val category: String,
    val title: String,
    val body: String,
    val status: ArticleStatus,
    val updatedBy: String,
    val updatedAt: Instant,
    val publishedAt: Instant?,
)

/** What staff send to create an article; checked by the service before it is stored. */
data class ArticleDraft(
    val slug: String,
    val language: String,
    val category: String,
    val title: String,
    val body: String,
)

/** What staff send to change an article's text; slug and language never change. */
data class ArticleText(
    val category: String,
    val title: String,
    val body: String,
)

/** The life of a support request: open until staff answer, answered, then closed by staff. */
enum class SupportStatus(
    val key: String,
) {
    OPEN("open"),
    ANSWERED("answered"),
    CLOSED("closed"),
    ;

    companion object {
        fun ofKey(key: String): SupportStatus? = entries.firstOrNull { it.key == key }
    }
}

/** The closed list of subjects a person picks for a request. */
enum class SupportCategory(
    val key: String,
) {
    ACCOUNT("account"),
    DOCUMENTS("documents"),
    FILING("filing"),
    PAYMENTS("payments"),
    OTHER("other"),
    ;

    companion object {
        fun ofKey(key: String): SupportCategory? = entries.firstOrNull { it.key == key }
    }
}

/** A staff answer to a request; [authorId] is the staff member's audit actor. */
data class SupportReply(
    val id: UUID,
    val requestId: UUID,
    val authorId: String,
    val message: String,
    val createdAt: Instant,
)

/** A person's support request with its replies, oldest reply first. [ownerId] is the token `sub` that sent it. */
data class SupportRequest(
    val id: UUID,
    val ownerId: String,
    val category: SupportCategory,
    val message: String,
    val status: SupportStatus,
    val createdAt: Instant,
    val updatedAt: Instant,
    val closedAt: Instant?,
    val replies: List<SupportReply>,
)

/** A row of the staff inbox: no message text. */
data class SupportRequestSummary(
    val id: UUID,
    val ownerId: String,
    val category: SupportCategory,
    val status: SupportStatus,
    val createdAt: Instant,
    val updatedAt: Instant,
    val replyCount: Int,
)
