package bg.taxfiller.accounting.repository.books

import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.repository.uuid
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.time.YearMonth
import java.util.UUID

/** Fixed assets and how much of their depreciation is in the books. */
interface AssetStore : BookRecordStore {
    /** The depreciation of [assets] in entries, drafts too, that were not taken back; in [from]..[to] when given. */
    fun booked(
        firmId: UUID,
        assets: Collection<UUID>,
        from: YearMonth? = null,
        to: YearMonth? = null,
    ): Map<UUID, BigDecimal>

    fun book(
        home: BookHome,
        entryId: UUID,
        month: YearMonth,
        amounts: Map<UUID, BigDecimal>,
    )
}

class JdbcAssetRepository(
    jdbc: JdbcClient,
) : JdbcBookRecordRepository(jdbc, "fixed_asset", "t.inventory_number, t.id"),
    AssetStore {
    override fun booked(
        firmId: UUID,
        assets: Collection<UUID>,
        from: YearMonth?,
        to: YearMonth?,
    ): Map<UUID, BigDecimal> {
        if (assets.isEmpty()) return emptyMap()
        return jdbc
            .sql(
                "select d.asset_id, sum(d.amount) as amount from asset_depreciation d where d.firm_id = :firm and d.asset_id in (:ids) " +
                    "and d.month >= :from and d.month <= :to " +
                    "and not exists (select 1 from journal_entry r where r.firm_id = d.firm_id and r.reversal_of = d.entry_id) " +
                    "group by d.asset_id",
            ).param("firm", firmId)
            .param("ids", assets.toList())
            .param("from", from?.toString() ?: FIRST)
            .param("to", to?.toString() ?: LAST)
            .query { rs, _ -> rs.uuid("asset_id") to rs.getBigDecimal("amount") }
            .list()
            .toMap()
    }

    override fun book(
        home: BookHome,
        entryId: UUID,
        month: YearMonth,
        amounts: Map<UUID, BigDecimal>,
    ) = amounts.forEach { (asset, amount) ->
        jdbc
            .sql("insert into asset_depreciation (firm_id, entity_id, asset_id, entry_id, month, amount) values (?, ?, ?, ?, ?, ?)")
            .params(home.firmId, home.entityId, asset, entryId, month.toString(), amount)
            .update()
    }

    private companion object {
        /** Before and after every month there is. */
        const val FIRST = "0000-01"
        const val LAST = "9999-12"
    }
}
