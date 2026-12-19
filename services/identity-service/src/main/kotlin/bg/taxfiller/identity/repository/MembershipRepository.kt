package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.MemberStatus
import bg.taxfiller.identity.model.Membership
import bg.taxfiller.identity.model.MyFirm
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** Rows of `membership` (AX04): who works in which firm, with which firm roles. Times come from the caller's clock. */
@Repository
class MembershipRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(membership: Membership) {
        jdbc
            .sql(
                """
                insert into membership (id, firm_id, user_id, roles, status, team, version, joined_at)
                values (?, ?, ?, cast(? as text[]), ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                membership.id,
                membership.firmId,
                membership.userId,
                PgArrays.text(membership.roles),
                membership.status.code,
                membership.team,
                membership.version,
                pgTime(membership.joinedAt),
            ).update()
    }

    fun findById(id: UUID): Membership? = one("select * from membership where id = ?", id)

    fun findByFirmAndUser(
        firmId: UUID,
        userId: UUID,
    ): Membership? = one("select * from membership where firm_id = ? and user_id = ?", firmId, userId)

    /** The membership locked until the transaction ends, so two partners cannot both remove the last partner. */
    fun findByIdForUpdate(id: UUID): Membership? = one("select * from membership where id = ? for update", id)

    /** Members of the firm, the active first, then by joining time; at most [limit]. */
    fun listByFirm(
        firmId: UUID,
        limit: Int,
    ): List<Membership> =
        jdbc
            .sql("select * from membership where firm_id = ? order by status, joined_at, id limit ?")
            .params(firmId, limit)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** Every membership of the user with the firm's name and whether it is the user's active firm. */
    fun listOfUser(userId: UUID): List<MyFirm> =
        jdbc
            .sql(
                """
                select m.firm_id, f.name, m.roles, m.status, (u.active_firm_id = m.firm_id) as active
                  from membership m join firm f on f.id = m.firm_id join app_user u on u.id = m.user_id
                 where m.user_id = ? order by f.name, f.id
                """.trimIndent(),
            ).param(userId)
            .query { rs: ResultSet, _: Int ->
                MyFirm(
                    firmId = rs.getObject("firm_id", UUID::class.java),
                    name = rs.getString("name"),
                    roles = PgArrays.readText(rs, "roles"),
                    status = MemberStatus.of(rs.getString("status")),
                    active = rs.getBoolean("active"),
                )
            }.list()

    /** The user's active membership of [firmId], or null (none, or deactivated). */
    fun activeOf(
        userId: UUID,
        firmId: UUID,
    ): Membership? = one("select * from membership where user_id = ? and firm_id = ? and status = 'active'", userId, firmId)

    /** Whether the user is an active member of any firm (they then need a second factor at sign-in). */
    fun hasAnyActive(userId: UUID): Boolean =
        jdbc
            .sql("select exists (select 1 from membership where user_id = ? and status = 'active')")
            .param(userId)
            .query(Boolean::class.java)
            .single()

    /** Every membership of the user, active or not, oldest first. */
    fun listByUser(userId: UUID): List<Membership> =
        jdbc
            .sql("select * from membership where user_id = ? order by joined_at, id")
            .param(userId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /**
     * Active partners of the firm, their rows locked (in id order) until the transaction ends, so two partners leaving at
     * once cannot both count the other one.
     */
    fun lockActivePartners(firmId: UUID): Int =
        jdbc
            .sql("select id from membership where firm_id = ? and status = 'active' and 'partner' = any(roles) order by id for update")
            .param(firmId)
            .query(UUID::class.java)
            .list()
            .size

    /** Active members of the firm, whatever their roles. */
    fun countActive(firmId: UUID): Int =
        jdbc
            .sql("select count(*) from membership where firm_id = ? and status = 'active'")
            .param(firmId)
            .query(Int::class.java)
            .single()

    /** Active members of the firm holding the partner role. */
    fun countActivePartners(firmId: UUID): Int =
        jdbc
            .sql("select count(*) from membership where firm_id = ? and status = 'active' and 'partner' = any(roles)")
            .param(firmId)
            .query(Int::class.java)
            .single()

    /** Saves roles and team when the row is still at [expectedVersion]; null when it moved on. */
    fun update(
        id: UUID,
        roles: Set<String>,
        team: String?,
        expectedVersion: Int,
    ): Membership? =
        one(
            "update membership set roles = cast(? as text[]), team = ?, version = version + 1 where id = ? and version = ? returning *",
            PgArrays.text(roles),
            team,
            id,
            expectedVersion,
        )

    /** Marks the member inactive with the handover; null when it was not active. */
    fun deactivate(
        id: UUID,
        handoverTo: UUID?,
        at: Instant,
    ): Membership? =
        one(
            """
            update membership set status = 'inactive', deactivated_at = ?, handover_to = cast(? as uuid), version = version + 1
             where id = ? and status = 'active' returning *
            """.trimIndent(),
            pgTime(at),
            handoverTo,
            id,
        )

    /** Makes the member active again, with [roles] when given (an accepted invitation); null when it was active. */
    fun reactivate(
        id: UUID,
        roles: Set<String>?,
    ): Membership? =
        one(
            """
            update membership set status = 'active', deactivated_at = null, handover_to = null, version = version + 1,
                                  roles = coalesce(cast(? as text[]), roles)
             where id = ? and status = 'inactive' returning *
            """.trimIndent(),
            roles?.let { PgArrays.text(it) },
            id,
        )

    private fun one(
        sql: String,
        vararg params: Any?,
    ): Membership? =
        jdbc
            .sql(sql)
            .params(*params)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    private fun map(rs: ResultSet): Membership =
        Membership(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            userId = rs.getObject("user_id", UUID::class.java),
            roles = PgArrays.readText(rs, "roles"),
            status = MemberStatus.of(rs.getString("status")),
            team = rs.getString("team"),
            version = rs.getInt("version"),
            joinedAt = rs.pgInstant("joined_at")!!,
            deactivatedAt = rs.pgInstant("deactivated_at"),
            handoverTo = rs.getObject("handover_to", UUID::class.java),
        )
}
