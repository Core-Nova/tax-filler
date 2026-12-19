package bg.taxfiller.admin.entity

import java.time.Instant
import java.util.UUID

/** Row of `help_article`; [language] and [status] are the keys stored in the table. */
data class HelpArticleEntity(
    val id: UUID,
    val slug: String,
    val language: String,
    val category: String,
    val title: String,
    val body: String,
    val status: String,
    val createdBy: String,
    val updatedBy: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val publishedAt: Instant?,
)

/** Row of `support_request`; [message] is personal data and never leaves the service except to its owner and staff. */
data class SupportRequestEntity(
    val id: UUID,
    val ownerId: String,
    val category: String,
    val message: String,
    val status: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val closedAt: Instant?,
    val closedBy: String?,
)

/** Row of `support_reply`. */
data class SupportReplyEntity(
    val id: UUID,
    val requestId: UUID,
    val authorId: String,
    val message: String,
    val createdAt: Instant,
)

/** A row of the inbox query: the request without its message and the number of replies. */
data class SupportSummaryEntity(
    val id: UUID,
    val ownerId: String,
    val category: String,
    val status: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val replyCount: Int,
)
