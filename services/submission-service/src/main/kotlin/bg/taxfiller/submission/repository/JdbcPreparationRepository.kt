package bg.taxfiller.submission.repository

import bg.taxfiller.submission.entity.PreparationEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

class JdbcPreparationRepository(
    private val jdbc: JdbcClient,
) : PreparationRepository,
    PreparationExportRepository {
    override fun insert(entity: PreparationEntity): Boolean =
        jdbc
            .sql(
                """
                insert into preparation (id, case_id, case_version, tax_year, currency, rule_pack_version, taxpayer_sub,
                                         prepared_by, idempotency_key, snapshot, snapshot_sha256, created_at,
                                         rule_pack_checksum)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?)
                on conflict do nothing
                """.trimIndent(),
            ).params(
                entity.id,
                entity.caseId,
                entity.caseVersion,
                entity.taxYear,
                entity.currency,
                entity.rulePackVersion,
                entity.taxpayerSub,
                entity.preparedBy,
                entity.idempotencyKey,
                entity.snapshot,
                entity.snapshotSha256,
                Timestamp.from(entity.createdAt),
                entity.rulePackChecksum,
            ).update() == 1

    override fun find(id: UUID): PreparationEntity? =
        jdbc
            .sql("$SELECT where id = ?")
            .param(id)
            .query(::map)
            .optional()
            .orElse(null)

    override fun findByCaseVersion(
        caseId: UUID,
        caseVersion: Int,
    ): PreparationEntity? =
        jdbc
            .sql("$SELECT where case_id = ? and case_version = ?")
            .params(caseId, caseVersion)
            .query(::map)
            .optional()
            .orElse(null)

    override fun findByKey(
        taxpayerSub: UUID,
        idempotencyKey: String,
    ): PreparationEntity? =
        jdbc
            .sql("$SELECT where taxpayer_sub = ? and idempotency_key = ?")
            .params(taxpayerSub, idempotencyKey)
            .query(::map)
            .optional()
            .orElse(null)

    override fun listForCase(caseId: UUID): List<PreparationEntity> =
        jdbc
            .sql("$SELECT where case_id = ? order by created_at desc, case_version desc")
            .param(caseId)
            .query(::map)
            .list()

    override fun listForTaxpayer(taxpayerSub: UUID): List<PreparationEntity> =
        jdbc
            .sql("$SELECT where taxpayer_sub = ? order by created_at desc, case_version desc")
            .param(taxpayerSub)
            .query(::map)
            .list()

    private fun map(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = PreparationEntity(
        id = rs.getObject("id", UUID::class.java),
        caseId = rs.getObject("case_id", UUID::class.java),
        caseVersion = rs.getInt("case_version"),
        taxYear = rs.getInt("tax_year"),
        currency = rs.getString("currency"),
        rulePackVersion = rs.getString("rule_pack_version"),
        taxpayerSub = rs.getObject("taxpayer_sub", UUID::class.java),
        preparedBy = rs.getObject("prepared_by", UUID::class.java),
        idempotencyKey = rs.getString("idempotency_key"),
        snapshot = rs.getString("snapshot_text"),
        snapshotSha256 = rs.getString("snapshot_sha256"),
        createdAt = rs.getTimestamp("created_at").toInstant(),
        rulePackChecksum = rs.getString("rule_pack_checksum"),
    )

    private companion object {
        const val SELECT =
            "select id, case_id, case_version, tax_year, currency, rule_pack_version, taxpayer_sub, prepared_by, " +
                "idempotency_key, snapshot::text as snapshot_text, snapshot_sha256, created_at, rule_pack_checksum from preparation"
    }
}
