package bg.taxfiller.admin.dto

import java.time.Instant

/** An article in a list (no body): `HelpArticleSummary` of admin.yaml. */
data class HelpArticleSummaryDto(
    val id: String,
    val slug: String,
    val language: String,
    val category: String,
    val title: String,
    val status: String,
    val updatedAt: Instant,
)

/** One article with its body: `HelpArticle`. */
data class HelpArticleDto(
    val id: String,
    val slug: String,
    val language: String,
    val category: String,
    val title: String,
    val body: String,
    val status: String,
    val updatedAt: Instant,
    val publishedAt: Instant?,
)

/** Response of `GET /v1/help/articles`: published articles of one language. */
data class HelpArticleListDto(
    val articles: List<HelpArticleSummaryDto>,
)

/** Response of `GET /v1/admin/help/articles`: every article. */
data class AdminHelpArticleListDto(
    val articles: List<HelpArticleSummaryDto>,
)

/** Body of `POST /v1/admin/help/articles`; fields are checked by the service, so all may be missing here. */
data class NewHelpArticleDto(
    val slug: String? = null,
    val language: String? = null,
    val category: String? = null,
    val title: String? = null,
    val body: String? = null,
)

/** Body of `PUT /v1/admin/help/articles/{id}`. */
data class HelpArticleChangeDto(
    val category: String? = null,
    val title: String? = null,
    val body: String? = null,
)

/** Body of `POST /v1/support/requests`. */
data class NewSupportRequestDto(
    val category: String? = null,
    val message: String? = null,
)

/** Body of `POST /v1/admin/support/requests/{id}/replies`. */
data class SupportReplyBodyDto(
    val message: String? = null,
)

/** A staff answer as the person sees it: never who wrote it. */
data class SupportReplyDto(
    val id: String,
    val message: String,
    val createdAt: Instant,
)

/** A person's own request: `SupportRequest`. */
data class SupportRequestDto(
    val id: String,
    val category: String,
    val message: String,
    val status: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val replies: List<SupportReplyDto>,
)

/** Response of `GET /v1/support/requests`. */
data class SupportRequestListDto(
    val requests: List<SupportRequestDto>,
)

/** A row of the staff inbox: `AdminSupportRequestSummary` (no message text). */
data class AdminSupportRequestSummaryDto(
    val id: String,
    val userId: String,
    val category: String,
    val status: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val replyCount: Int,
)

/** Response of `GET /v1/admin/support/requests`. */
data class AdminSupportRequestListDto(
    val requests: List<AdminSupportRequestSummaryDto>,
)

/** A staff answer as staff see it, with the opaque author id. */
data class AdminSupportReplyDto(
    val id: String,
    val message: String,
    val createdAt: Instant,
    val authorId: String,
)

/** One request as staff see it: `AdminSupportRequest`. */
data class AdminSupportRequestDto(
    val id: String,
    val userId: String,
    val category: String,
    val message: String,
    val status: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val closedAt: Instant?,
    val replies: List<AdminSupportReplyDto>,
)
