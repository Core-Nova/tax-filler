package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.LegalAcceptanceEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.util.UUID

/** Appends and reads `legal_acceptance` (V46). There is no update: a new acceptance is a new row. */
@Repository
class LegalAcceptanceRepository(
    private val jdbc: JdbcClient,
) {
    fun append(acceptance: LegalAcceptanceEntity) {
        jdbc
            .sql("insert into legal_acceptance (firm_id, accepted_by, document, version, accepted_at) values (?, ?, ?, ?, ?)")
            .params(
                acceptance.firmId,
                acceptance.acceptedBy,
                acceptance.document,
                acceptance.version,
                pgTime(acceptance.acceptedAt),
            ).update()
    }

    /** The newest acceptance of each document for the firm. */
    fun newestOfFirm(firmId: UUID): List<LegalAcceptanceEntity> =
        read("select distinct on (document) * from legal_acceptance where firm_id = ? order by document, id desc", firmId)

    /** The newest acceptance of each document the person made for themselves, not for a firm. */
    fun newestOfPerson(userId: UUID): List<LegalAcceptanceEntity> =
        read(
            "select distinct on (document) * from legal_acceptance where accepted_by = ? and firm_id is null order by document, id desc",
            userId,
        )

    /** Everything the person accepted, for themselves or for a firm, newest first (the account's export). */
    fun allBy(userId: UUID): List<LegalAcceptanceEntity> =
        read("select * from legal_acceptance where accepted_by = ? order by id desc", userId)

    private fun read(
        sql: String,
        id: UUID,
    ): List<LegalAcceptanceEntity> =
        jdbc
            .sql(sql)
            .param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    private fun map(rs: ResultSet) =
        LegalAcceptanceEntity(
            firmId = rs.getObject("firm_id", UUID::class.java),
            acceptedBy = rs.getObject("accepted_by", UUID::class.java),
            document = rs.getString("document"),
            version = rs.getString("version"),
            acceptedAt = rs.pgInstant("accepted_at")!!,
        )
}
