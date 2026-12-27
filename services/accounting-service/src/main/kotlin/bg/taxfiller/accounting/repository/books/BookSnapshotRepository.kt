package bg.taxfiller.accounting.repository.books

import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.BookSnapshot
import bg.taxfiller.accounting.model.books.TrialBalance
import bg.taxfiller.accounting.repository.instant
import bg.taxfiller.accounting.repository.sql
import bg.taxfiller.accounting.repository.uuid
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** What the months and years of the books were closed with; a snapshot is written once and never changed. */
interface BookSnapshotStore {
    fun insert(
        home: BookHome,
        snapshot: BookSnapshot,
    )

    /** Every close of the month or year [recordId], newest first. */
    fun of(
        firmId: UUID,
        recordId: UUID,
    ): List<BookSnapshot>
}

class JdbcBookSnapshotRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : BookSnapshotStore {
    override fun insert(
        home: BookHome,
        snapshot: BookSnapshot,
    ) {
        jdbc
            .sql(
                "insert into book_snapshot " +
                    "(id, firm_id, entity_id, record_id, revision, currency, result, checksum, closed_at, closed_by) " +
                    "values (?, ?, ?, ?, ?, ?, cast(? as jsonb), ?, ?, ?)",
            ).params(
                snapshot.id,
                home.firmId,
                home.entityId,
                snapshot.recordId,
                snapshot.revision,
                snapshot.balance.currency,
                json.writeValueAsString(snapshot.balance),
                snapshot.checksum,
                snapshot.closedAt.sql(),
                snapshot.closedBy,
            ).update()
    }

    override fun of(
        firmId: UUID,
        recordId: UUID,
    ): List<BookSnapshot> =
        jdbc
            .sql("select * from book_snapshot where firm_id = ? and record_id = ? order by revision desc")
            .params(firmId, recordId)
            .query { rs, _ ->
                BookSnapshot(
                    rs.uuid("id"),
                    rs.uuid("record_id"),
                    rs.getInt("revision"),
                    json.readValue(rs.getString("result"), TrialBalance::class.java),
                    rs.getString("checksum"),
                    rs.instant("closed_at"),
                    rs.getString("closed_by"),
                )
            }.list()
}
