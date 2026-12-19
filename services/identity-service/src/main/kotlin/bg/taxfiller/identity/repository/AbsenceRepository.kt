package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.Absence
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.LocalDate
import java.util.UUID

/** Rows of `absence` (AX04): dates and the covering member only. */
@Repository
class AbsenceRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(absence: Absence) {
        jdbc
            .sql(
                """
                insert into absence (id, firm_id, membership_id, starts_on, ends_on, cover_membership_id, version, created_by,
                                     created_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                absence.id,
                absence.firmId,
                absence.membershipId,
                absence.startsOn,
                absence.endsOn,
                absence.coverMembershipId,
                absence.version,
                absence.createdBy,
                pgTime(absence.createdAt),
            ).update()
    }

    fun findById(id: UUID): Absence? =
        jdbc
            .sql("select * from absence where id = ?")
            .param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** The firm's absences, latest start first; at most [limit]. */
    fun listByFirm(
        firmId: UUID,
        limit: Int,
    ): List<Absence> =
        jdbc
            .sql("select * from absence where firm_id = ? order by starts_on desc, id limit ?")
            .params(firmId, limit)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** Absences of the membership [membershipId] and those it covers, oldest first. */
    fun listInvolving(membershipId: UUID): List<Absence> =
        jdbc
            .sql("select * from absence where membership_id = ? or cover_membership_id = ? order by created_at, id")
            .params(membershipId, membershipId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    fun delete(id: UUID): Boolean =
        jdbc
            .sql("delete from absence where id = ?")
            .param(id)
            .update() == 1

    private fun map(rs: ResultSet): Absence =
        Absence(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            membershipId = rs.getObject("membership_id", UUID::class.java),
            startsOn = rs.getObject("starts_on", LocalDate::class.java),
            endsOn = rs.getObject("ends_on", LocalDate::class.java),
            coverMembershipId = rs.getObject("cover_membership_id", UUID::class.java),
            version = rs.getInt("version"),
            createdBy = rs.getObject("created_by", UUID::class.java),
            createdAt = rs.pgInstant("created_at")!!,
        )
}
