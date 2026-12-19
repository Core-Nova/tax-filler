package bg.taxfiller.admin.repository

import bg.taxfiller.admin.entity.HelpArticleEntity
import bg.taxfiller.admin.entity.SupportReplyEntity
import bg.taxfiller.admin.entity.SupportRequestEntity
import bg.taxfiller.admin.entity.SupportSummaryEntity
import java.util.UUID

/** Reads help articles. */
interface HelpArticleReader {
    /** Articles of [language] in [status], newest change first; [titleWords] filters by title, case ignored. */
    fun list(
        language: String,
        status: String,
        titleWords: String?,
    ): List<HelpArticleEntity>

    /** Every article, both languages and statuses, by slug then language. */
    fun listAll(): List<HelpArticleEntity>

    fun find(id: UUID): HelpArticleEntity?

    fun findBySlug(
        slug: String,
        language: String,
    ): HelpArticleEntity?
}

/** Writes help articles. */
interface HelpArticleWriter {
    fun insert(entity: HelpArticleEntity)

    /** Replaces every column but id, slug, language, created_by and created_at. */
    fun update(entity: HelpArticleEntity)
}

/** Reads support requests and their replies. */
interface SupportRequestReader {
    fun find(id: UUID): SupportRequestEntity?

    /** The owner's requests, newest first. */
    fun listByOwner(ownerId: String): List<SupportRequestEntity>

    /** The inbox in [status], oldest first, at most [limit]. */
    fun listByStatus(
        status: String,
        limit: Int,
    ): List<SupportSummaryEntity>

    /** How many of the owner's requests are not closed. */
    fun countNotClosed(ownerId: String): Int

    /** Replies of the given requests, oldest first. */
    fun replies(requestIds: Collection<UUID>): List<SupportReplyEntity>
}

/** Writes support requests and replies. */
interface SupportRequestWriter {
    fun insert(entity: SupportRequestEntity)

    /** Sets status, updated_at, closed_at and closed_by. */
    fun updateStatus(entity: SupportRequestEntity)

    fun insertReply(reply: SupportReplyEntity)
}

/** Erases a person's support correspondence (their requests; the replies go with them). */
interface SupportRequestEraser {
    /** Returns how many requests were deleted; 0 when there were none (erasing twice is harmless). */
    fun deleteByOwner(ownerId: String): Int
}
