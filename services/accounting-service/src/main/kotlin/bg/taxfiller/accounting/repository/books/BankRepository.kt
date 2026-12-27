package bg.taxfiller.accounting.repository.books

import bg.taxfiller.accounting.model.books.BankMatch
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.repository.instant
import bg.taxfiller.accounting.repository.intOrNull
import bg.taxfiller.accounting.repository.sql
import bg.taxfiller.accounting.repository.texts
import bg.taxfiller.accounting.repository.uuid
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.util.UUID

/** Bank movements and what was accepted for them. */
interface BankStore : BookRecordStore {
    /** The places of [statementId] that are stored already. */
    fun positions(
        firmId: UUID,
        entityId: UUID,
        statementId: UUID,
    ): Set<Int>

    /** Those of [keys] that came with more than one statement. */
    fun repeatedKeys(
        firmId: UUID,
        entityId: UUID,
        keys: Collection<String>,
    ): Set<String>

    /** The matches of [movements], oldest first. */
    fun matches(
        firmId: UUID,
        movements: Collection<UUID>,
    ): List<BankMatch>

    fun addMatch(
        home: BookHome,
        match: BankMatch,
    )

    fun removeMatch(
        firmId: UUID,
        id: UUID,
    )
}

class JdbcBankRepository(
    jdbc: JdbcClient,
) : JdbcBookRecordRepository(jdbc, "bank_movement", "t.booked_on desc, t.statement_id, t.position, t.id"),
    BankStore {
    override fun positions(
        firmId: UUID,
        entityId: UUID,
        statementId: UUID,
    ): Set<Int> =
        jdbc
            .sql("select position from bank_movement where firm_id = ? and entity_id = ? and statement_id = ?")
            .params(firmId, entityId, statementId)
            .query(Int::class.java)
            .list()
            .toSet()

    override fun repeatedKeys(
        firmId: UUID,
        entityId: UUID,
        keys: Collection<String>,
    ): Set<String> {
        if (keys.isEmpty()) return emptySet()
        return jdbc
            .sql(
                "select entry_key from bank_movement where firm_id = :firm and entity_id = :entity and entry_key in (:keys) " +
                    "group by entry_key having count(distinct statement_id) > 1",
            ).param("firm", firmId)
            .param("entity", entityId)
            .param("keys", keys.toList())
            .query(String::class.java)
            .list()
            .toSet()
    }

    override fun matches(
        firmId: UUID,
        movements: Collection<UUID>,
    ): List<BankMatch> {
        if (movements.isEmpty()) return emptyList()
        return jdbc
            .sql("select * from bank_match where firm_id = :firm and movement_id in (:ids) order by matched_at, id")
            .param("firm", firmId)
            .param("ids", movements.toList())
            .query { rs, _ -> match(rs) }
            .list()
    }

    private fun match(rs: ResultSet) =
        BankMatch(
            rs.uuid("id"),
            rs.uuid("movement_id"),
            rs.uuid("entry_id"),
            rs.getBigDecimal("amount"),
            rs.intOrNull("score"),
            rs.texts("reasons"),
            rs.getString("matched_by"),
            rs.instant("matched_at"),
        )

    override fun addMatch(
        home: BookHome,
        match: BankMatch,
    ) {
        jdbc
            .sql(
                "insert into bank_match (id, firm_id, entity_id, movement_id, entry_id, amount, score, reasons, matched_by, matched_at) " +
                    "values (?, ?, ?, ?, ?, ?, ?, coalesce(string_to_array(nullif(?, ''), ','), '{}'), ?, ?)",
            ).params(
                match.id,
                home.firmId,
                home.entityId,
                match.movementId,
                match.entryId,
                match.amount,
                match.score,
                match.reasons.joinToString(","),
                match.matchedBy,
                match.matchedAt.sql(),
            ).update()
    }

    override fun removeMatch(
        firmId: UUID,
        id: UUID,
    ) {
        jdbc.sql("delete from bank_match where firm_id = ? and id = ?").params(firmId, id).update()
    }
}
