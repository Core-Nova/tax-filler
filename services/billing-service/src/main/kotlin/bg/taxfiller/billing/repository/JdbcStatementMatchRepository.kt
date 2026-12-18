package bg.taxfiller.billing.repository

import bg.taxfiller.billing.model.MatchViewer
import bg.taxfiller.billing.model.StatementImport
import bg.taxfiller.billing.model.StatementMatch
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * The statement matching tables over JDBC (AF41c): `consumed_event`, `statement_matching_settings`,
 * `statement_import` and `statement_match`. Arrays of ids are sent as PostgreSQL array literals.
 */
class JdbcStatementMatchRepository(
    private val jdbc: JdbcClient,
) : ConsumedEvents,
    StatementMatchingSettingsStore,
    StatementImportStore,
    StatementMatchStore {
    override fun firstTime(
        firmId: UUID,
        eventId: UUID,
        subject: String,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into consumed_event (firm_id, event_id, subject, consumed_at) values (?, ?, ?, ?) " +
                    "on conflict (firm_id, event_id) do nothing",
            ).params(firmId, eventId, subject, Timestamp.from(at))
            .update() == 1

    override fun ownClientId(firmId: UUID): UUID? =
        jdbc
            .sql("select own_client_id from statement_matching_settings where firm_id = ?")
            .param(firmId)
            .query { rs, _ -> rs.getObject("own_client_id", UUID::class.java) }
            .list()
            .firstOrNull()

    override fun save(
        firmId: UUID,
        ownClientId: UUID?,
        by: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into statement_matching_settings (firm_id, own_client_id, updated_by, updated_at) values (?, ?, ?, ?) " +
                    "on conflict (firm_id) do update set own_client_id = excluded.own_client_id, " +
                    "updated_by = excluded.updated_by, updated_at = excluded.updated_at",
            ).params(firmId, ownClientId, by, Timestamp.from(at))
            .update()
    }

    override fun insert(import: StatementImport): Boolean =
        jdbc
            .sql(
                "insert into statement_import (firm_id, document_id, client_id, format, transaction_count, status, received_at) " +
                    "values (?, ?, ?, ?, ?, ?, ?) on conflict (firm_id, document_id) do nothing",
            ).params(
                import.firmId,
                import.documentId,
                import.clientId,
                import.format,
                import.transactionCount,
                import.status,
                Timestamp.from(import.receivedAt),
            ).update() == 1

    override fun find(
        firmId: UUID,
        documentId: UUID,
        forUpdate: Boolean,
    ): StatementImport? =
        jdbc
            .sql("select * from statement_import where firm_id = ? and document_id = ?" + if (forUpdate) " for update" else "")
            .params(firmId, documentId)
            .query(::import)
            .list()
            .firstOrNull()

    override fun list(
        firmId: UUID,
        status: String?,
        limit: Int,
    ): List<StatementImport> =
        jdbc
            .sql(
                "select * from statement_import where firm_id = :firm and (cast(:status as text) is null or status = :status) " +
                    "order by received_at desc, document_id limit :limit",
            ).param("firm", firmId)
            .param("status", status)
            .param("limit", limit)
            .query(::import)
            .list()

    override fun markProposed(
        firmId: UUID,
        documentId: UUID,
        by: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                "update statement_import set status = 'proposed', proposed_by = ?, proposed_at = ? " +
                    "where firm_id = ? and document_id = ?",
            ).params(by, Timestamp.from(at), firmId, documentId)
            .update()
    }

    override fun insert(match: StatementMatch) {
        jdbc
            .sql(
                "insert into statement_match (id, firm_id, document_id, statement_no, entry_no, amount, currency, booked_on, " +
                    "status, basis, invoice_id, candidates, client_ids, created_at) " +
                    "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, cast(? as uuid[]), cast(? as uuid[]), ?)",
            ).params(
                match.id,
                match.firmId,
                match.documentId,
                match.statementNo,
                match.entryNo,
                match.amount,
                match.currency,
                Date.valueOf(match.bookedOn),
                match.status,
                match.basis,
                match.invoiceId,
                arrayOf(match.candidates),
                arrayOf(match.clientIds),
                Timestamp.from(match.createdAt),
            ).update()
    }

    override fun forDocument(
        firmId: UUID,
        documentId: UUID,
        status: String?,
        viewer: MatchViewer,
    ): List<StatementMatch> =
        jdbc
            .sql(
                "select * from statement_match m where m.firm_id = :firm and m.document_id = :document " +
                    "and (cast(:status as text) is null or m.status = :status) and $VISIBLE order by m.statement_no, m.entry_no",
            ).param("firm", firmId)
            .param("document", documentId)
            .param("status", status)
            .param("seeRestricted", viewer.seeRestricted)
            .param("viewer", viewer.sub)
            .query(::match)
            .list()

    override fun findForUpdate(
        firmId: UUID,
        id: UUID,
        viewer: MatchViewer,
    ): StatementMatch? =
        jdbc
            .sql("select * from statement_match m where m.firm_id = :firm and m.id = :id and $VISIBLE for update")
            .param("firm", firmId)
            .param("id", id)
            .param("seeRestricted", viewer.seeRestricted)
            .param("viewer", viewer.sub)
            .query(::match)
            .list()
            .firstOrNull()

    override fun decide(match: StatementMatch) {
        jdbc
            .sql("update statement_match set status = ?, invoice_id = ?, decided_by = ?, decided_at = ? where firm_id = ? and id = ?")
            .params(match.status, match.invoiceId, match.decidedBy, match.decidedAt?.let(Timestamp::from), match.firmId, match.id)
            .update()
    }

    private fun arrayOf(ids: List<UUID>): String = ids.joinToString(",", "{", "}")

    private fun ids(
        rs: ResultSet,
        column: String,
    ): List<UUID> {
        val values = rs.getArray(column)?.array as? Array<*> ?: return emptyList()
        return values.map { it as? UUID ?: UUID.fromString(it.toString()) }
    }

    private fun import(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): StatementImport =
        StatementImport(
            firmId = rs.getObject("firm_id", UUID::class.java),
            documentId = rs.getObject("document_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            format = rs.getString("format"),
            transactionCount = rs.getInt("transaction_count"),
            status = rs.getString("status"),
            receivedAt = rs.getTimestamp("received_at").toInstant(),
            proposedAt = rs.getTimestamp("proposed_at")?.toInstant(),
            proposedBy = rs.getString("proposed_by"),
        )

    private fun match(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): StatementMatch =
        StatementMatch(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            documentId = rs.getObject("document_id", UUID::class.java),
            statementNo = rs.getInt("statement_no"),
            entryNo = rs.getInt("entry_no"),
            amount = rs.getBigDecimal("amount"),
            currency = rs.getString("currency"),
            bookedOn = rs.getDate("booked_on").toLocalDate(),
            status = rs.getString("status"),
            basis = rs.getString("basis"),
            invoiceId = rs.getObject("invoice_id", UUID::class.java),
            candidates = ids(rs, "candidates"),
            clientIds = ids(rs, "client_ids"),
            decidedBy = rs.getString("decided_by"),
            decidedAt = rs.getTimestamp("decided_at")?.toInstant(),
            createdAt = rs.getTimestamp("created_at").toInstant(),
        )

    private companion object {
        /** A match none of whose candidates' client groups is restricted from the viewer. */
        const val VISIBLE =
            "(cast(:seeRestricted as boolean) or not exists (select 1 from client_access ca where ca.firm_id = m.firm_id " +
                "and ca.client_id = any(m.client_ids) and ca.restricted and not (cast(:viewer as text) = any(ca.members))))"
    }
}
