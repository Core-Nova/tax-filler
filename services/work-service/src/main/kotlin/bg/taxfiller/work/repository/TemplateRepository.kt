package bg.taxfiller.work.repository

import bg.taxfiller.work.entity.TemplateRow
import bg.taxfiller.work.entity.TemplateUseRow
import bg.taxfiller.work.entity.TemplateVersionRow
import bg.taxfiller.work.model.TemplateFilter
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

/** The firm's templates: heads, versions and uses (`firm_template`, `firm_template_version`, `template_use`). */
interface TemplateStore {
    fun list(
        firmId: UUID,
        filter: TemplateFilter,
    ): List<TemplateRow>

    fun find(
        firmId: UUID,
        id: UUID,
        forUpdate: Boolean = false,
    ): TemplateRow?

    fun nameTaken(
        firmId: UUID,
        kind: String,
        name: String,
        exceptId: UUID?,
    ): Boolean

    fun count(firmId: UUID): Int

    fun saveHead(row: TemplateRow)

    fun addVersion(row: TemplateVersionRow)

    fun version(
        firmId: UUID,
        id: UUID,
        version: Int,
    ): TemplateVersionRow?

    fun versions(
        firmId: UUID,
        id: UUID,
    ): List<TemplateVersionRow>

    fun addUse(row: TemplateUseRow)

    fun uses(
        firmId: UUID,
        targetId: UUID,
    ): List<TemplateUseRow>
}

/** [TemplateStore] over JDBC; row-level security on `firm_id` is the second fence, queries filter by firm too. */
class JdbcTemplateRepository(
    private val jdbc: JdbcClient,
) : TemplateStore {
    override fun list(
        firmId: UUID,
        filter: TemplateFilter,
    ): List<TemplateRow> =
        jdbc
            .sql(
                """
                select $HEAD from firm_template
                where firm_id = :firm and (cast(:kind as text) is null or kind = :kind)
                  and (cast(:status as text) is null or status = :status)
                  and (cast(:q as text) is null or lower(name) like '%' || lower(:q) || '%')
                order by lower(name), id
                """.trimIndent(),
            ).param("firm", firmId)
            .param("kind", filter.kind)
            .param("status", filter.status)
            .param("q", filter.q?.replace("%", "")?.replace("_", ""))
            .query(::head)
            .list()

    override fun find(
        firmId: UUID,
        id: UUID,
        forUpdate: Boolean,
    ): TemplateRow? =
        jdbc
            .sql("select $HEAD from firm_template where firm_id = ? and id = ?${if (forUpdate) " for update" else ""}")
            .params(firmId, id)
            .query(::head)
            .optional()
            .orElse(null)

    override fun nameTaken(
        firmId: UUID,
        kind: String,
        name: String,
        exceptId: UUID?,
    ): Boolean =
        jdbc
            .sql(
                "select count(*) from firm_template where firm_id = :firm and kind = :kind and status = 'active' " +
                    "and lower(name) = lower(:name) and (cast(:except as uuid) is null or id <> :except)",
            ).param("firm", firmId)
            .param("kind", kind)
            .param("name", name)
            .param("except", exceptId)
            .query(Int::class.java)
            .single() > 0

    override fun count(firmId: UUID): Int =
        jdbc
            .sql("select count(*) from firm_template where firm_id = ?")
            .params(firmId)
            .query(Int::class.java)
            .single()

    override fun saveHead(row: TemplateRow) {
        jdbc
            .sql(
                """
                insert into firm_template (id, firm_id, kind, name, status, version, created_at, updated_at, created_by)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                on conflict (id) do update set name = excluded.name, status = excluded.status, version = excluded.version,
                    updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(
                row.id,
                row.firmId,
                row.kind,
                row.name,
                row.status,
                row.version,
                Timestamp.from(row.createdAt),
                Timestamp.from(row.updatedAt),
                row.createdBy,
            ).update()
    }

    override fun addVersion(row: TemplateVersionRow) {
        jdbc
            .sql(
                "insert into firm_template_version (template_id, firm_id, version, name, content, created_at, created_by) " +
                    "values (?, ?, ?, ?, cast(? as jsonb), ?, ?)",
            ).params(row.templateId, row.firmId, row.version, row.name, row.content, Timestamp.from(row.createdAt), row.createdBy)
            .update()
    }

    override fun version(
        firmId: UUID,
        id: UUID,
        version: Int,
    ): TemplateVersionRow? =
        jdbc
            .sql("select $VERSION from firm_template_version where firm_id = ? and template_id = ? and version = ?")
            .params(firmId, id, version)
            .query(::versionRow)
            .optional()
            .orElse(null)

    override fun versions(
        firmId: UUID,
        id: UUID,
    ): List<TemplateVersionRow> =
        jdbc
            .sql("select $VERSION from firm_template_version where firm_id = ? and template_id = ? order by version desc")
            .params(firmId, id)
            .query(::versionRow)
            .list()

    override fun addUse(row: TemplateUseRow) {
        jdbc
            .sql(
                "insert into template_use (id, firm_id, template_id, version, kind, target_type, target_id, used_by, used_at) " +
                    "values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                row.id,
                row.firmId,
                row.templateId,
                row.version,
                row.kind,
                row.targetType,
                row.targetId,
                row.usedBy,
                Timestamp.from(row.usedAt),
            ).update()
    }

    override fun uses(
        firmId: UUID,
        targetId: UUID,
    ): List<TemplateUseRow> =
        jdbc
            .sql(
                "select id, firm_id, template_id, version, kind, target_type, target_id, used_by, used_at from template_use " +
                    "where firm_id = ? and target_id = ? order by used_at, id",
            ).params(firmId, targetId)
            .query(::use)
            .list()

    private fun head(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ) = TemplateRow(
        rs.getObject("id", UUID::class.java),
        rs.getObject("firm_id", UUID::class.java),
        rs.getString("kind"),
        rs.getString("name"),
        rs.getString("status"),
        rs.getInt("version"),
        rs.getTimestamp("created_at").toInstant(),
        rs.getTimestamp("updated_at").toInstant(),
        rs.getString("created_by"),
    )

    private fun versionRow(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ) = TemplateVersionRow(
        rs.getObject("template_id", UUID::class.java),
        rs.getObject("firm_id", UUID::class.java),
        rs.getInt("version"),
        rs.getString("name"),
        rs.getString("content"),
        rs.getTimestamp("created_at").toInstant(),
        rs.getString("created_by"),
    )

    private fun use(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ) = TemplateUseRow(
        rs.getObject("id", UUID::class.java),
        rs.getObject("firm_id", UUID::class.java),
        rs.getObject("template_id", UUID::class.java),
        rs.getInt("version"),
        rs.getString("kind"),
        rs.getString("target_type"),
        rs.getObject("target_id", UUID::class.java),
        rs.getString("used_by"),
        rs.getTimestamp("used_at").toInstant(),
    )

    private companion object {
        const val HEAD = "id, firm_id, kind, name, status, version, created_at, updated_at, created_by"
        const val VERSION = "template_id, firm_id, version, name, content::text as content, created_at, created_by"
    }
}
