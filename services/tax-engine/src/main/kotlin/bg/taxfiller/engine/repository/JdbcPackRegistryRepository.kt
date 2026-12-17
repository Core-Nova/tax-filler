package bg.taxfiller.engine.repository

import bg.taxfiller.engine.model.ChangeKind
import bg.taxfiller.engine.model.ChangeState
import bg.taxfiller.engine.model.PackChange
import bg.taxfiller.engine.model.PackSource
import bg.taxfiller.engine.model.PackStatus
import bg.taxfiller.engine.model.RegisteredPack
import bg.taxfiller.jurisdiction.JurisdictionKey
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** [PackRegistryRepository] on PostgreSQL (Flyway `V1__pack_registry.sql`). */
class JdbcPackRegistryRepository(
    private val jdbc: JdbcClient,
) : PackRegistryRepository {
    override fun insertIfAbsent(pack: RegisteredPack): Boolean =
        jdbc
            .sql(
                """
                insert into jurisdiction_pack (id, country, tax_year, pack_version, checksum, status, opens_at, closes_at,
                    source, bundle_key, created_at, status_changed_at, published_by, published_at, approved_by, approved_at)
                values (:id, :country, :year, :version, :checksum, :status, :opensAt, :closesAt,
                    :source, :bundleKey, :createdAt, :createdAt, :publishedBy, :publishedAt, :approvedBy, :approvedAt)
                on conflict (country, tax_year, pack_version) do nothing
                """.trimIndent(),
            ).param("id", pack.id)
            .param("country", pack.key.country.value)
            .param("year", pack.key.taxYear)
            .param("version", pack.packVersion)
            .param("checksum", pack.checksum)
            .param("status", pack.status.code)
            .param("opensAt", ts(pack.opensAt))
            .param("closesAt", ts(pack.closesAt))
            .param("source", pack.source.code)
            .param("bundleKey", pack.bundleKey)
            .param("createdAt", ts(pack.createdAt))
            .param("publishedBy", pack.publishedBy)
            .param("publishedAt", ts(pack.publishedAt))
            .param("approvedBy", pack.approvedBy)
            .param("approvedAt", ts(pack.approvedAt))
            .update() == 1

    override fun find(id: UUID): RegisteredPack? =
        jdbc
            .sql("select * from jurisdiction_pack where id = ?")
            .param(id)
            .query(::pack)
            .optional()
            .orElse(null)

    override fun find(
        key: JurisdictionKey,
        packVersion: String,
    ): RegisteredPack? =
        jdbc
            .sql("select * from jurisdiction_pack where country = ? and tax_year = ? and pack_version = ?")
            .param(key.country.value)
            .param(key.taxYear)
            .param(packVersion)
            .query(::pack)
            .optional()
            .orElse(null)

    override fun all(): List<RegisteredPack> =
        jdbc
            .sql("select * from jurisdiction_pack order by country, tax_year, created_at, pack_version")
            .query(::pack)
            .list()

    override fun applyStatus(
        id: UUID,
        change: PackChange,
        decidedBy: String,
        at: Instant,
    ) {
        val publish = change.kind == ChangeKind.PUBLISH
        jdbc
            .sql(
                """
                update jurisdiction_pack set status = :status, opens_at = :opensAt, closes_at = :closesAt,
                    status_changed_at = :at,
                    published_by = case when :publish then :requestedBy else published_by end,
                    published_at = case when :publish then :requestedAt else published_at end,
                    approved_by = :decidedBy, approved_at = :at
                where id = :id
                """.trimIndent(),
            ).param("status", change.toStatus.code)
            .param("opensAt", ts(change.opensAt))
            .param("closesAt", ts(change.closesAt))
            .param("at", ts(at))
            .param("publish", publish)
            .param("requestedBy", change.requestedBy)
            .param("requestedAt", ts(change.requestedAt))
            .param("decidedBy", decidedBy)
            .param("id", id)
            .update()
    }

    override fun insertChange(change: PackChange) {
        jdbc
            .sql(
                """
                insert into pack_change (id, pack_id, kind, from_status, to_status, opens_at, closes_at, requested_by,
                    requested_at, state)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                change.id,
                change.packId,
                change.kind.code,
                change.fromStatus.code,
                change.toStatus.code,
                ts(change.opensAt),
                ts(change.closesAt),
                change.requestedBy,
                ts(change.requestedAt),
                change.state.code,
            ).update()
    }

    override fun findChange(id: UUID): PackChange? =
        jdbc
            .sql("select * from pack_change where id = ?")
            .param(id)
            .query(::change)
            .optional()
            .orElse(null)

    override fun pendingChange(packId: UUID): PackChange? =
        jdbc
            .sql("select * from pack_change where pack_id = ? and state = 'pending'")
            .param(packId)
            .query(::change)
            .optional()
            .orElse(null)

    override fun changes(limit: Int): List<PackChange> =
        jdbc
            .sql(
                """
                (select * from pack_change where state = 'pending')
                union all
                (select * from pack_change where state <> 'pending' order by decided_at desc limit ?)
                order by requested_at desc
                """.trimIndent(),
            ).param(limit)
            .query(::change)
            .list()

    override fun decide(
        id: UUID,
        state: ChangeState,
        decidedBy: String,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("update pack_change set state = ?, decided_by = ?, decided_at = ? where id = ? and state = 'pending'")
            .params(state.code, decidedBy, ts(at), id)
            .update() == 1

    override fun lockStatus(id: UUID): PackStatus? =
        jdbc
            .sql("select status from jurisdiction_pack where id = ? for update")
            .param(id)
            .query(String::class.java)
            .optional()
            .map { PackStatus.of(it) }
            .orElse(null)

    private companion object {
        fun ts(at: Instant?): Timestamp? = at?.let(Timestamp::from)

        fun instant(
            rs: ResultSet,
            column: String,
        ): Instant? = rs.getTimestamp(column)?.toInstant()

        @Suppress("UNUSED_PARAMETER")
        fun pack(
            rs: ResultSet,
            row: Int,
        ): RegisteredPack =
            RegisteredPack(
                id = rs.getObject("id", UUID::class.java),
                key = JurisdictionKey.of(rs.getString("country"), rs.getInt("tax_year")),
                packVersion = rs.getString("pack_version"),
                checksum = rs.getString("checksum"),
                status = PackStatus.of(rs.getString("status")) ?: error("unknown pack status"),
                opensAt = instant(rs, "opens_at"),
                closesAt = instant(rs, "closes_at"),
                source = PackSource.of(rs.getString("source")),
                bundleKey = rs.getString("bundle_key"),
                createdAt = instant(rs, "created_at") ?: error("created_at is not null"),
                statusChangedAt = instant(rs, "status_changed_at") ?: error("status_changed_at is not null"),
                publishedBy = rs.getString("published_by"),
                publishedAt = instant(rs, "published_at"),
                approvedBy = rs.getString("approved_by"),
                approvedAt = instant(rs, "approved_at"),
            )

        @Suppress("UNUSED_PARAMETER")
        fun change(
            rs: ResultSet,
            row: Int,
        ): PackChange =
            PackChange(
                id = rs.getObject("id", UUID::class.java),
                packId = rs.getObject("pack_id", UUID::class.java),
                kind = ChangeKind.of(rs.getString("kind")),
                fromStatus = PackStatus.of(rs.getString("from_status")) ?: error("unknown pack status"),
                toStatus = PackStatus.of(rs.getString("to_status")) ?: error("unknown pack status"),
                opensAt = instant(rs, "opens_at"),
                closesAt = instant(rs, "closes_at"),
                requestedBy = rs.getString("requested_by"),
                requestedAt = instant(rs, "requested_at") ?: error("requested_at is not null"),
                state = ChangeState.of(rs.getString("state")),
                decidedBy = rs.getString("decided_by"),
                decidedAt = instant(rs, "decided_at"),
            )
    }
}
