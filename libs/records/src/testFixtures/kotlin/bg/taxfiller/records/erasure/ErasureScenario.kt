package bg.taxfiller.records.erasure

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmClientDeleted
import bg.taxfiller.messaging.FirmDeleted
import bg.taxfiller.messaging.FirmErasureEvents
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Instant
import java.util.UUID

/** The beans of a service the scenario drives, as the consumers and the job would. */
data class ErasureBeans(
    val listener: FirmErasureListener,
    val erasure: ScopeErasureService,
    val jdbc: JdbcClient,
    val json: ObjectMapper,
)

/**
 * The deletion of a client group and of a firm over a service's whole schema (V48): one row in every table for the scope
 * that goes and for the ones that stay, then identity's announcement, then a look at each table. The answers are what is
 * wrong, in words; empty is good.
 */
class ErasureScenario(
    private val coverage: ErasureCoverage,
    private val beans: ErasureBeans,
    /** False when a table's own id is the client group's: then the other firm's client group has another one. */
    private val sameIdElsewhere: Boolean = true,
) {
    /** One client group of a firm goes; another one of it and the same id at another firm stay. */
    fun clientGroup(): List<String> {
        val (firm, other) = UUID.randomUUID() to UUID.randomUUID()
        val (gone, stays) = UUID.randomUUID() to UUID.randomUUID()
        val goneRows = coverage.seed(firm, gone)
        val stayRows = coverage.seed(firm, stays, coverage.ofClient, goneRows)
        val otherRows = coverage.seed(other, if (sameIdElsewhere) gone else UUID.randomUUID())
        val request = UUID.randomUUID()
        send(FirmErasureEvents.CLIENT_DELETED, FirmClientDeleted(UUID.randomUUID(), NOW, firm, request, gone, 1))
        run()

        val left = coverage.present(firm, goneRows)
        val stored = setOf(ErasurePlan.IDEMPOTENCY_KEYS.table)
        val named = goneRows.filterValues { it["client_id"] == gone.toString() }.keys
        val guarded = coverage.guardedByClient.intersect(coverage.ofClient).intersect(named)
        return listOfNotNull(
            report("still holds the client group", left.intersect(coverage.ofClient)),
            report("lost rows of the firm", goneRows.keys - coverage.ofClient - left),
            report("lost another client group", stayRows.keys - coverage.present(firm, stayRows) - stored),
            report("lost another firm", otherRows.keys - coverage.present(other, otherRows)),
            report("can be written again", coverage.writable(firm, gone, goneRows, guarded).toSet()),
        ) + confirmation(request)
    }

    /** A whole firm goes, another one stays. */
    fun firm(): List<String> {
        val (firm, other) = UUID.randomUUID() to UUID.randomUUID()
        val client = UUID.randomUUID()
        val goneRows = coverage.seed(firm, client)
        val otherRows = coverage.seed(other, if (sameIdElsewhere) client else UUID.randomUUID())
        val request = UUID.randomUUID()
        send(FirmErasureEvents.FIRM_DELETED, FirmDeleted(UUID.randomUUID(), NOW, firm, request, 1))
        run()
        return listOfNotNull(
            report("still holds the firm", coverage.present(firm, goneRows) - coverage.outlivesFirm),
            report("lost what outlives the firm", coverage.outlivesFirm - coverage.present(firm, goneRows)),
            report("lost another firm", otherRows.keys - coverage.present(other, otherRows)),
            report(
                "can be written again",
                coverage.writable(firm, client, goneRows, coverage.guardedTables.intersect(goneRows.keys)).toSet(),
            ),
        ) + confirmation(request)
    }

    /** The confirmation of [request] in the outbox: there, once, and with ids, codes and counts only. */
    private fun confirmation(request: UUID): List<String> {
        val sent = messages(FirmErasureEvents.COMPLETED).filter { it["requestId"].asText() == request.toString() }
        if (sent.size != 1) return listOf("${sent.size} confirmations; last error: ${lastError(request)}")
        val fields =
            sent
                .single()
                .fieldNames()
                .asSequence()
                .toSet()
        return listOfNotNull(report("fields nobody expects", fields - FIELDS))
    }

    private fun messages(subject: String): List<JsonNode> =
        beans.jdbc
            .sql("select payload::text from outbox_event where subject = ?")
            .param(subject)
            .query(String::class.java)
            .list()
            .map(beans.json::readTree)

    private fun lastError(request: UUID): String? =
        beans.jdbc
            .sql("select coalesce(last_error, 'none') from scope_erasure where request_id = ?")
            .param(request)
            .query(String::class.java)
            .optional()
            .orElse("never recorded")

    private fun send(
        subject: String,
        payload: Any,
    ) = beans.listener.onEvent(Event(subject, beans.json.writeValueAsBytes(payload), UUID.randomUUID().toString(), 1))

    private fun run() {
        var passes = 0
        while (beans.erasure.runDue() && passes < MAX_PASSES) passes++
    }

    private fun report(
        what: String,
        tables: Set<String>,
    ): String? = if (tables.isEmpty()) null else "$what: ${tables.sorted()}"

    private companion object {
        const val MAX_PASSES = 20
        val NOW: Instant = Instant.parse("2026-06-15T09:00:00Z")
        val FIELDS =
            setOf("eventId", "occurredAt", "schemaVersion", "firmId", "requestId", "clientId", "service", "deleted", "kept")
    }
}
