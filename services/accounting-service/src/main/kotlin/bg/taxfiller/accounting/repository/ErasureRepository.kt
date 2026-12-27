package bg.taxfiller.accounting.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** How many records an entity's bookkeeping holds. */
data class ErasureCounts(
    val periods: Int,
    val entries: Int,
    val snapshots: Int,
)

/** Counts and removes everything this service holds of one entity, in the firm's transaction. */
interface ErasureStore {
    fun count(
        firmId: UUID,
        entityId: UUID,
    ): ErasureCounts

    /** The latest month (`YYYY-MM`) the entity has books for. */
    fun lastMonth(
        firmId: UUID,
        entityId: UUID,
    ): String?

    /** Removes the months with their entries, imports, snapshots and files, the profile, and the history of them all. */
    fun erase(
        firmId: UUID,
        profileId: UUID,
        entityId: UUID,
    )
}

class JdbcErasureRepository(
    private val jdbc: JdbcClient,
) : ErasureStore {
    override fun count(
        firmId: UUID,
        entityId: UUID,
    ): ErasureCounts =
        jdbc
            .sql(
                "select (select count(*) from vat_period where firm_id = :firm and entity_id = :entity) as periods, " +
                    "(select count(*) from vat_entry where firm_id = :firm and entity_id = :entity) as entries, " +
                    "(select count(*) from vat_snapshot s join vat_period p on p.id = s.period_id " +
                    "where s.firm_id = :firm and p.entity_id = :entity) as snapshots",
            ).param("firm", firmId)
            .param("entity", entityId)
            .query { rs, _ -> ErasureCounts(rs.getInt("periods"), rs.getInt("entries"), rs.getInt("snapshots")) }
            .single()

    override fun lastMonth(
        firmId: UUID,
        entityId: UUID,
    ): String? =
        jdbc
            .sql("select period from vat_period where firm_id = ? and entity_id = ? order by period desc limit 1")
            .params(firmId, entityId)
            .query(String::class.java)
            .optional()
            .orElse(null)

    override fun erase(
        firmId: UUID,
        profileId: UUID,
        entityId: UUID,
    ) {
        listOf(
            "delete from record_activity where firm_id = :firm and (record_id = :profile " +
                "or record_id in (select id from vat_period where firm_id = :firm and entity_id = :entity) " +
                "or record_id in (select id from vat_entry where firm_id = :firm and entity_id = :entity))",
            "delete from vat_period where firm_id = :firm and entity_id = :entity",
            "delete from accounting_profile where firm_id = :firm and id = :profile",
        ).forEach { statement ->
            jdbc
                .sql(statement)
                .param("firm", firmId)
                .param("profile", profileId)
                .param("entity", entityId)
                .update()
        }
    }
}
