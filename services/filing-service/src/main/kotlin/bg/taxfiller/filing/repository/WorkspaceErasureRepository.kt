package bg.taxfiller.filing.repository

import bg.taxfiller.filing.model.StaleDraft
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.util.UUID

/** The managed taxpayers of a deleted firm's workspace (`erased_workspace_taxpayer`, V48) and their returns there. */
@Repository
class WorkspaceErasureRepository(
    private val jdbc: JdbcClient,
) {
    fun remember(
        requestId: UUID,
        taxpayerIds: List<UUID>,
    ) {
        taxpayerIds.distinct().forEach {
            jdbc.sql("insert into erased_workspace_taxpayer (request_id, taxpayer_id) values (?, ?)").params(requestId, it).update()
        }
    }

    fun next(
        requestId: UUID,
        limit: Int,
    ): List<UUID> =
        jdbc
            .sql("select taxpayer_id from erased_workspace_taxpayer where request_id = ? order by taxpayer_id limit ?")
            .params(requestId, limit)
            .query(UUID::class.java)
            .list()

    fun done(
        requestId: UUID,
        taxpayerId: UUID,
    ) {
        jdbc.sql("delete from erased_workspace_taxpayer where request_id = ? and taxpayer_id = ?").params(requestId, taxpayerId).update()
    }

    /** The taxpayer's returns in that workspace, whatever their status, a correction before the return it corrects. */
    fun casesOf(
        workspaceId: UUID,
        taxpayerId: UUID,
    ): List<StaleDraft> =
        jdbc
            .sql(
                "select id, taxpayer_id, tax_year, updated_at from tax_case where workspace_id = ? and taxpayer_id = ? " +
                    "order by (kind = 'original'), id for update",
            ).params(workspaceId, taxpayerId)
            .query { rs: ResultSet, _: Int ->
                StaleDraft(
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("taxpayer_id", UUID::class.java),
                    rs.getInt("tax_year"),
                    rs.getTimestamp("updated_at").toInstant(),
                )
            }.list()

    /** Whether the taxpayer has any return left here, outside that workspace. */
    fun hasOtherCases(taxpayerId: UUID): Boolean =
        jdbc
            .sql("select exists (select 1 from tax_case where taxpayer_id = ?)")
            .param(taxpayerId)
            .query(Boolean::class.java)
            .single()

    fun forgetConsent(taxpayerId: UUID) {
        jdbc.sql("delete from health_consent where taxpayer_id = ?").param(taxpayerId).update()
        jdbc.sql("delete from reminder_log where subject = ?").param(taxpayerId).update()
    }
}
