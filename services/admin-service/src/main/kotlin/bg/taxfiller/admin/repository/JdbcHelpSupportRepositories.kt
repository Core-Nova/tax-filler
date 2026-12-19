package bg.taxfiller.admin.repository

import bg.taxfiller.admin.entity.HelpArticleEntity
import bg.taxfiller.admin.entity.SupportReplyEntity
import bg.taxfiller.admin.entity.SupportRequestEntity
import bg.taxfiller.admin.entity.SupportSummaryEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

private fun ResultSet.instantOrNull(column: String): Instant? = getObject(column, OffsetDateTime::class.java)?.toInstant()

private fun ResultSet.instant(column: String): Instant = getObject(column, OffsetDateTime::class.java).toInstant()

private fun ResultSet.uuid(column: String): UUID = getObject(column, UUID::class.java)

private fun Instant?.utc(): OffsetDateTime? = this?.let { OffsetDateTime.ofInstant(it, ZoneOffset.UTC) }

private const val ARTICLE_COLUMNS =
    "id, slug, language, category, title, body, status, created_by, updated_by, created_at, updated_at, published_at"

/** PostgreSQL implementation of the article reader and writer. */
class JdbcHelpArticleRepository(
    private val jdbc: JdbcClient,
) : HelpArticleReader,
    HelpArticleWriter {
    override fun list(
        language: String,
        status: String,
        titleWords: String?,
    ): List<HelpArticleEntity> =
        jdbc
            .sql(
                "select $ARTICLE_COLUMNS from help_article where language = ? and status = ? " +
                    "and (? = '' or position(lower(?) in lower(title)) > 0) order by updated_at desc, slug",
            ).params(language, status, titleWords.orEmpty(), titleWords.orEmpty())
            .query(::article)
            .list()

    override fun listAll(): List<HelpArticleEntity> =
        jdbc.sql("select $ARTICLE_COLUMNS from help_article order by slug, language").query(::article).list()

    override fun find(id: UUID): HelpArticleEntity? =
        jdbc
            .sql("select $ARTICLE_COLUMNS from help_article where id = ?")
            .param(id)
            .query(::article)
            .optional()
            .orElse(null)

    override fun findBySlug(
        slug: String,
        language: String,
    ): HelpArticleEntity? =
        jdbc
            .sql("select $ARTICLE_COLUMNS from help_article where slug = ? and language = ?")
            .params(slug, language)
            .query(::article)
            .optional()
            .orElse(null)

    override fun insert(entity: HelpArticleEntity) {
        jdbc
            .sql("insert into help_article ($ARTICLE_COLUMNS) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .params(
                entity.id,
                entity.slug,
                entity.language,
                entity.category,
                entity.title,
                entity.body,
                entity.status,
                entity.createdBy,
                entity.updatedBy,
                entity.createdAt.utc(),
                entity.updatedAt.utc(),
                entity.publishedAt.utc(),
            ).update()
    }

    override fun update(entity: HelpArticleEntity) {
        jdbc
            .sql(
                "update help_article set category = ?, title = ?, body = ?, status = ?, updated_by = ?, updated_at = ?, " +
                    "published_at = ? where id = ?",
            ).params(
                entity.category,
                entity.title,
                entity.body,
                entity.status,
                entity.updatedBy,
                entity.updatedAt.utc(),
                entity.publishedAt.utc(),
                entity.id,
            ).update()
    }

    private fun article(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = HelpArticleEntity(
        id = rs.uuid("id"),
        slug = rs.getString("slug"),
        language = rs.getString("language"),
        category = rs.getString("category"),
        title = rs.getString("title"),
        body = rs.getString("body"),
        status = rs.getString("status"),
        createdBy = rs.getString("created_by"),
        updatedBy = rs.getString("updated_by"),
        createdAt = rs.instant("created_at"),
        updatedAt = rs.instant("updated_at"),
        publishedAt = rs.instantOrNull("published_at"),
    )
}

private const val REQUEST_COLUMNS = "id, owner_id, category, message, status, created_at, updated_at, closed_at, closed_by"

/** PostgreSQL implementation of the support request reader and writer. */
class JdbcSupportRequestRepository(
    private val jdbc: JdbcClient,
) : SupportRequestReader,
    SupportRequestWriter,
    SupportRequestEraser {
    override fun find(id: UUID): SupportRequestEntity? =
        jdbc
            .sql("select $REQUEST_COLUMNS from support_request where id = ?")
            .param(id)
            .query(::request)
            .optional()
            .orElse(null)

    override fun listByOwner(ownerId: String): List<SupportRequestEntity> =
        jdbc
            .sql("select $REQUEST_COLUMNS from support_request where owner_id = ? order by created_at desc, id")
            .param(ownerId)
            .query(::request)
            .list()

    override fun listByStatus(
        status: String,
        limit: Int,
    ): List<SupportSummaryEntity> =
        jdbc
            .sql(
                """
                select r.id, r.owner_id, r.category, r.status, r.created_at, r.updated_at,
                       (select count(*) from support_reply p where p.request_id = r.id) as reply_count
                from support_request r where r.status = ? order by r.created_at, r.id limit ?
                """.trimIndent(),
            ).params(status, limit)
            .query(::summary)
            .list()

    override fun countNotClosed(ownerId: String): Int =
        jdbc
            .sql("select count(*) from support_request where owner_id = ? and status <> 'closed'")
            .param(ownerId)
            .query(Int::class.java)
            .single()

    override fun replies(requestIds: Collection<UUID>): List<SupportReplyEntity> {
        if (requestIds.isEmpty()) return emptyList()
        return jdbc
            .sql(
                "select id, request_id, author_id, message, created_at from support_reply " +
                    "where request_id in (:ids) order by created_at, id",
            ).param("ids", requestIds.toList())
            .query(::reply)
            .list()
    }

    override fun insert(entity: SupportRequestEntity) {
        jdbc
            .sql("insert into support_request ($REQUEST_COLUMNS) values (?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .params(
                entity.id,
                entity.ownerId,
                entity.category,
                entity.message,
                entity.status,
                entity.createdAt.utc(),
                entity.updatedAt.utc(),
                entity.closedAt.utc(),
                entity.closedBy,
            ).update()
    }

    override fun updateStatus(entity: SupportRequestEntity) {
        jdbc
            .sql("update support_request set status = ?, updated_at = ?, closed_at = ?, closed_by = ? where id = ?")
            .params(entity.status, entity.updatedAt.utc(), entity.closedAt.utc(), entity.closedBy, entity.id)
            .update()
    }

    override fun insertReply(reply: SupportReplyEntity) {
        jdbc
            .sql("insert into support_reply (id, request_id, author_id, message, created_at) values (?, ?, ?, ?, ?)")
            .params(reply.id, reply.requestId, reply.authorId, reply.message, reply.createdAt.utc())
            .update()
    }

    /** `support_reply` rows go with their request (`on delete cascade`). */
    override fun deleteByOwner(ownerId: String): Int =
        jdbc
            .sql("delete from support_request where owner_id = ?")
            .param(ownerId)
            .update()

    private fun request(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = SupportRequestEntity(
        id = rs.uuid("id"),
        ownerId = rs.getString("owner_id"),
        category = rs.getString("category"),
        message = rs.getString("message"),
        status = rs.getString("status"),
        createdAt = rs.instant("created_at"),
        updatedAt = rs.instant("updated_at"),
        closedAt = rs.instantOrNull("closed_at"),
        closedBy = rs.getString("closed_by"),
    )

    private fun summary(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = SupportSummaryEntity(
        id = rs.uuid("id"),
        ownerId = rs.getString("owner_id"),
        category = rs.getString("category"),
        status = rs.getString("status"),
        createdAt = rs.instant("created_at"),
        updatedAt = rs.instant("updated_at"),
        replyCount = rs.getInt("reply_count"),
    )

    private fun reply(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = SupportReplyEntity(
        id = rs.uuid("id"),
        requestId = rs.uuid("request_id"),
        authorId = rs.getString("author_id"),
        message = rs.getString("message"),
        createdAt = rs.instant("created_at"),
    )
}
