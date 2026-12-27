package bg.taxfiller.accounting.repository.profile

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.repository.EntityRecordStore
import bg.taxfiller.accounting.repository.JdbcEntityRecordRepository
import bg.taxfiller.accounting.repository.sql
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** The accounting profiles: one per client entity of the firm. */
interface ProfileStore : EntityRecordStore {
    fun ofEntity(
        firmId: UUID,
        entityId: UUID,
    ): EntityRecordRow?
}

class JdbcProfileRepository(
    jdbc: JdbcClient,
) : JdbcEntityRecordRepository(jdbc, "accounting_profile", "t.created_at desc, t.id"),
    ProfileStore {
    override fun ofEntity(
        firmId: UUID,
        entityId: UUID,
    ): EntityRecordRow? = one("firm_id = ? and entity_id = ?", firmId, entityId)

    override fun insertRow(row: EntityRecordRow) {
        jdbc
            .sql(
                "insert into accounting_profile (id, firm_id, client_id, entity_id, version, status, data, created_at, updated_at) " +
                    "values (?, ?, ?, ?, ?, ?, cast(? as jsonb), ?, ?)",
            ).params(
                row.id,
                row.firmId,
                row.clientId,
                row.entityId,
                row.version,
                row.status,
                row.data,
                row.createdAt.sql(),
                row.updatedAt.sql(),
            ).update()
    }
}
