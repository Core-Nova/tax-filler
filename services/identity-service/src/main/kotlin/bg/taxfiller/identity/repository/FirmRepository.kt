package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.Firm
import bg.taxfiller.identity.model.FirmChange
import bg.taxfiller.identity.model.NewFirm
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** Rows of `firm` (AX04), each with its workspace row (AC03). Times come from the caller's clock. */
@Repository
class FirmRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(
        id: UUID,
        firm: NewFirm,
        createdBy: UUID,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into firm (id, name, default_language, timezone, mail_domain, version, created_by, created_at, updated_at)
                values (?, ?, ?, ?, ?, 1, ?, ?, ?)
                """.trimIndent(),
            ).params(id, firm.name, firm.defaultLanguage, firm.timezone, firm.mailDomain, createdBy, pgTime(at), pgTime(at))
            .update()
        // the firm's workspace (AC03): same id, nothing else copied
        jdbc.sql(WorkspaceRepository.FIRM_SQL).params(id, id, createdBy, pgTime(at)).update()
    }

    fun findById(id: UUID): Firm? =
        jdbc
            .sql("select * from firm where id = ?")
            .param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Applies [change] when the firm is still at [expectedVersion]; null when it moved on (or does not exist). */
    fun update(
        id: UUID,
        change: FirmChange,
        expectedVersion: Int,
        at: Instant,
    ): Firm? =
        jdbc
            .sql(
                """
                update firm set name = coalesce(cast(? as text), name),
                                default_language = coalesce(cast(? as text), default_language),
                                timezone = coalesce(cast(? as text), timezone), version = version + 1, updated_at = ?
                 where id = ? and version = ?
                returning *
                """.trimIndent(),
            ).params(change.name, change.defaultLanguage, change.timezone, pgTime(at), id, expectedVersion)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    private fun map(rs: ResultSet): Firm =
        Firm(
            id = rs.getObject("id", UUID::class.java),
            name = rs.getString("name"),
            defaultLanguage = rs.getString("default_language"),
            timezone = rs.getString("timezone"),
            mailDomain = rs.getString("mail_domain"),
            version = rs.getInt("version"),
            createdAt = rs.pgInstant("created_at")!!,
            updatedAt = rs.pgInstant("updated_at")!!,
        )
}

/** The account's active firm (`app_user.active_firm_id`): which firm goes into its access tokens as `ws`. */
@Repository
class ActiveFirmRepository(
    private val jdbc: JdbcClient,
) {
    fun of(userId: UUID): UUID? =
        jdbc
            .sql("select active_firm_id from app_user where id = ?")
            .param(userId)
            .query { rs: ResultSet, _: Int -> rs.getObject("active_firm_id", UUID::class.java) }
            .optional()
            .orElse(null)

    fun set(
        userId: UUID,
        firmId: UUID?,
    ) {
        jdbc
            .sql("update app_user set active_firm_id = cast(? as uuid) where id = ?")
            .params(firmId, userId)
            .update()
    }

    /** Clears the active firm of [userId] only when it is [firmId] (a deactivated member keeps their other firms). */
    fun clearIf(
        userId: UUID,
        firmId: UUID,
    ) {
        jdbc
            .sql("update app_user set active_firm_id = null where id = ? and active_firm_id = ?")
            .params(userId, firmId)
            .update()
    }
}
