package bg.taxfiller.admin.service

import bg.taxfiller.admin.entity.HelpArticleEntity
import bg.taxfiller.admin.mapper.HelpSupportEntityMapper
import bg.taxfiller.admin.model.ArticleDraft
import bg.taxfiller.admin.model.ArticleStatus
import bg.taxfiller.admin.model.ArticleText
import bg.taxfiller.admin.model.HelpArticle
import bg.taxfiller.admin.repository.HelpArticleReader
import bg.taxfiller.admin.repository.HelpArticleWriter
import bg.taxfiller.security.Principal
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/** Published help articles for the app (OP08): reference text, so any signed-in person may read them. */
class HelpArticleReadService(
    private val articles: HelpArticleReader,
    private val input: HelpSupportInput,
    private val mapper: HelpSupportEntityMapper,
) {
    fun published(
        language: String?,
        query: String?,
    ): List<HelpArticle> =
        articles
            .list(input.language(language).key, ArticleStatus.PUBLISHED.key, input.titleWords(query))
            .map(mapper::toArticle)

    /** A draft, or an article only in the other language, is not found. */
    fun published(
        slug: String,
        language: String?,
    ): HelpArticle {
        val found = articles.findBySlug(slug, input.language(language).key)
        if (found == null || found.status != ArticleStatus.PUBLISHED.key) throw NotFoundException(ARTICLE_NOT_FOUND)
        return mapper.toArticle(found)
    }
}

/**
 * Article editing in the admin panel. The controller declares the permission (ADMIN); the editor is recorded as the
 * token's audit actor (`act`, else `sub`). Log lines hold the article id and the action only, never its text.
 */
@Transactional
class HelpArticleAdminService(
    private val reader: HelpArticleReader,
    private val writer: HelpArticleWriter,
    private val input: HelpSupportInput,
    private val mapper: HelpSupportEntityMapper,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(HelpArticleAdminService::class.java)

    fun all(): List<HelpArticle> = reader.listAll().map(mapper::toArticle)

    fun one(id: String): HelpArticle = mapper.toArticle(load(id))

    fun create(
        principal: Principal,
        draft: ArticleDraft,
    ): HelpArticle {
        val checked = input.draft(draft)
        if (reader.findBySlug(checked.slug, checked.language) != null) throw ConflictException(ARTICLE_EXISTS, "Article exists")
        val text = input.text(ArticleText(checked.category, checked.title, checked.body))
        val now = clock.instant()
        val actor = principal.auditActor
        val entity =
            HelpArticleEntity(
                UUID.randomUUID(),
                checked.slug,
                checked.language,
                text.category,
                text.title,
                text.body,
                ArticleStatus.DRAFT.key,
                actor,
                actor,
                now,
                now,
                null,
            )
        writer.insert(entity)
        log.info("help article {} created by {}", entity.id, actor)
        return mapper.toArticle(entity)
    }

    fun change(
        principal: Principal,
        id: String,
        text: ArticleText,
    ): HelpArticle {
        val checked = input.text(text)
        val changed =
            load(id).copy(
                category = checked.category,
                title = checked.title,
                body = checked.body,
                updatedBy = principal.auditActor,
                updatedAt = clock.instant(),
            )
        writer.update(changed)
        log.info("help article {} changed by {}", changed.id, principal.auditActor)
        return mapper.toArticle(changed)
    }

    /** Publishing an article that is already published (or unpublishing a draft) changes nothing. */
    fun setStatus(
        principal: Principal,
        id: String,
        status: ArticleStatus,
    ): HelpArticle {
        val current = load(id)
        if (current.status == status.key) return mapper.toArticle(current)
        val now = clock.instant()
        val changed =
            current.copy(
                status = status.key,
                updatedBy = principal.auditActor,
                updatedAt = now,
                publishedAt = if (status == ArticleStatus.PUBLISHED) now else null,
            )
        writer.update(changed)
        log.info("help article {} set to {} by {}", changed.id, status.key, principal.auditActor)
        return mapper.toArticle(changed)
    }

    private fun load(id: String): HelpArticleEntity =
        reader.find(input.id(id, ARTICLE_NOT_FOUND)) ?: throw NotFoundException(ARTICLE_NOT_FOUND)
}

const val ARTICLE_NOT_FOUND = "article_not_found"
const val ARTICLE_EXISTS = "article_exists"
