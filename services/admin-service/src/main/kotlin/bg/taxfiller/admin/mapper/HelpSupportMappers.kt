package bg.taxfiller.admin.mapper

import bg.taxfiller.admin.dto.AdminSupportReplyDto
import bg.taxfiller.admin.dto.AdminSupportRequestDto
import bg.taxfiller.admin.dto.AdminSupportRequestSummaryDto
import bg.taxfiller.admin.dto.HelpArticleChangeDto
import bg.taxfiller.admin.dto.HelpArticleDto
import bg.taxfiller.admin.dto.HelpArticleSummaryDto
import bg.taxfiller.admin.dto.NewHelpArticleDto
import bg.taxfiller.admin.dto.SupportReplyDto
import bg.taxfiller.admin.dto.SupportRequestDto
import bg.taxfiller.admin.entity.HelpArticleEntity
import bg.taxfiller.admin.entity.SupportReplyEntity
import bg.taxfiller.admin.entity.SupportRequestEntity
import bg.taxfiller.admin.entity.SupportSummaryEntity
import bg.taxfiller.admin.model.ArticleDraft
import bg.taxfiller.admin.model.ArticleStatus
import bg.taxfiller.admin.model.ArticleText
import bg.taxfiller.admin.model.HelpArticle
import bg.taxfiller.admin.model.HelpLanguage
import bg.taxfiller.admin.model.SupportCategory
import bg.taxfiller.admin.model.SupportReply
import bg.taxfiller.admin.model.SupportRequest
import bg.taxfiller.admin.model.SupportRequestSummary
import bg.taxfiller.admin.model.SupportStatus

/** Rows to domain types and back for articles and support requests. */
class HelpSupportEntityMapper {
    fun toArticle(entity: HelpArticleEntity) =
        HelpArticle(
            id = entity.id,
            slug = entity.slug,
            language = HelpLanguage.ofKey(entity.language) ?: HelpLanguage.BG,
            category = entity.category,
            title = entity.title,
            body = entity.body,
            status = ArticleStatus.ofKey(entity.status),
            updatedBy = entity.updatedBy,
            updatedAt = entity.updatedAt,
            publishedAt = entity.publishedAt,
        )

    fun toRequest(
        entity: SupportRequestEntity,
        replies: List<SupportReplyEntity>,
    ) = SupportRequest(
        id = entity.id,
        ownerId = entity.ownerId,
        category = SupportCategory.ofKey(entity.category) ?: SupportCategory.OTHER,
        message = entity.message,
        status = SupportStatus.ofKey(entity.status) ?: SupportStatus.OPEN,
        createdAt = entity.createdAt,
        updatedAt = entity.updatedAt,
        closedAt = entity.closedAt,
        replies = replies.map(::toReply),
    )

    fun toSummary(entity: SupportSummaryEntity) =
        SupportRequestSummary(
            id = entity.id,
            ownerId = entity.ownerId,
            category = SupportCategory.ofKey(entity.category) ?: SupportCategory.OTHER,
            status = SupportStatus.ofKey(entity.status) ?: SupportStatus.OPEN,
            createdAt = entity.createdAt,
            updatedAt = entity.updatedAt,
            replyCount = entity.replyCount,
        )

    private fun toReply(entity: SupportReplyEntity) =
        SupportReply(entity.id, entity.requestId, entity.authorId, entity.message, entity.createdAt)
}

/** Domain types to the response shapes of admin.yaml, and request bodies to domain input. */
class HelpSupportDtoMapper {
    fun toSummaryDto(article: HelpArticle) =
        HelpArticleSummaryDto(
            id = article.id.toString(),
            slug = article.slug,
            language = article.language.key,
            category = article.category,
            title = article.title,
            status = article.status.key,
            updatedAt = article.updatedAt,
        )

    fun toDto(article: HelpArticle) =
        HelpArticleDto(
            id = article.id.toString(),
            slug = article.slug,
            language = article.language.key,
            category = article.category,
            title = article.title,
            body = article.body,
            status = article.status.key,
            updatedAt = article.updatedAt,
            publishedAt = article.publishedAt,
        )

    fun toDraft(body: NewHelpArticleDto) =
        ArticleDraft(
            body.slug.orEmpty(),
            body.language.orEmpty(),
            body.category.orEmpty(),
            body.title.orEmpty(),
            body.body.orEmpty(),
        )

    fun toText(body: HelpArticleChangeDto) = ArticleText(body.category.orEmpty(), body.title.orEmpty(), body.body.orEmpty())

    /** What the owner sees: staff answers without who wrote them. */
    fun toOwnerDto(request: SupportRequest) =
        SupportRequestDto(
            id = request.id.toString(),
            category = request.category.key,
            message = request.message,
            status = request.status.key,
            createdAt = request.createdAt,
            updatedAt = request.updatedAt,
            replies = request.replies.map { SupportReplyDto(it.id.toString(), it.message, it.createdAt) },
        )

    fun toStaffDto(request: SupportRequest) =
        AdminSupportRequestDto(
            id = request.id.toString(),
            userId = request.ownerId,
            category = request.category.key,
            message = request.message,
            status = request.status.key,
            createdAt = request.createdAt,
            updatedAt = request.updatedAt,
            closedAt = request.closedAt,
            replies = request.replies.map { AdminSupportReplyDto(it.id.toString(), it.message, it.createdAt, it.authorId) },
        )

    fun toStaffDto(summary: SupportRequestSummary) =
        AdminSupportRequestSummaryDto(
            id = summary.id.toString(),
            userId = summary.ownerId,
            category = summary.category.key,
            status = summary.status.key,
            createdAt = summary.createdAt,
            updatedAt = summary.updatedAt,
            replyCount = summary.replyCount,
        )
}
