package bg.taxfiller.practice.unit

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.security.Principal
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import com.fasterxml.jackson.databind.node.ObjectNode
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers
import org.mockito.Mockito
import java.time.Instant
import java.util.UUID

/** Shared builders for the unit tests of practice-service (no Spring context, no database). Every id is random, nothing is a real person's. */
object Json {
    val mapper: ObjectMapper = ObjectMapper().findAndRegisterModules().disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)

    fun obj(text: String = "{}"): ObjectNode = mapper.readTree(text) as ObjectNode
}

val FIRM: UUID = UUID.fromString("00000000-0000-0000-0000-00000000f1f1")
val NOW: Instant = Instant.parse("2027-03-01T09:00:00Z")

/** A member of the firm holding [roles] (firm role keys such as `partner`, `accountant`). */
fun member(
    sub: String = UUID.randomUUID().toString(),
    vararg roles: String,
) = Caller(
    Principal(
        subject = sub,
        actor = null,
        roles = emptySet(),
        scopes = emptySet(),
        taxYears = emptySet(),
        sessionId = null,
        delegationId = null,
        ws = FIRM.toString(),
        wsRoles = roles.toSet(),
    ),
    FIRM,
)

fun aRecord(
    status: String,
    data: String = "{}",
    clientId: UUID = UUID.randomUUID(),
    id: UUID = UUID.randomUUID(),
    version: Int = 1,
) = StoredRecord(id, FIRM, clientId, version, status, Json.obj(data), NOW, NOW)

fun contextOf(
    caller: Caller,
    record: StoredRecord,
    input: Map<String, Any?> = emptyMap(),
) = TransitionContext(caller, record, input)

/** A firm transaction that just runs its work (the real one needs a database). */
fun inlineTransactions(): FirmTransactions {
    val tx = Mockito.mock(FirmTransactions::class.java)
    Mockito
        .`when`(tx.inFirm<Any?>(anyK(), anyK()))
        .thenAnswer { (it.arguments[1] as () -> Any?).invoke() }
    return tx
}

@Suppress("UNCHECKED_CAST")
fun <T> anyK(): T = ArgumentMatchers.any<T>() as T

@Suppress("UNCHECKED_CAST")
fun <T> ArgumentCaptor<T>.captureK(): T = capture() as T

/** The `field` to `code` pairs of a 400 `validation_failed`. */
@Suppress("UNCHECKED_CAST")
fun bg.taxfiller.practice.model.ValidationFailedException.problems(): List<Pair<String, String>> =
    (extensions["errors"] as List<Map<String, String>>).map { it.getValue("field") to it.getValue("code") }

/** The client-group checks of a rule, over a mock reader holding [clients] and a guard that answers [decision]. */
class ClientWorld(
    decision: bg.taxfiller.security.authz.Decision =
        bg.taxfiller.security.authz.Decision
            .Allow(
                bg.taxfiller.security.authz.RelationshipKind.entries
                    .first(),
                "partner",
            ),
) {
    val reader: bg.taxfiller.practice.repository.RecordReader = Mockito.mock(bg.taxfiller.practice.repository.RecordReader::class.java)
    val rows =
        bg.taxfiller.practice.mapper
            .RecordRowMapper(Json.mapper)
    val guard: bg.taxfiller.web.authz.PermissionGuard = Mockito.mock(bg.taxfiller.web.authz.PermissionGuard::class.java)
    val clients =
        bg.taxfiller.practice.service
            .ClientReferences(reader, rows, guard)

    init {
        Mockito.`when`(guard.decide(anyK(), anyK(), anyK())).thenReturn(decision)
    }

    /** [record] is found in [table] by id. */
    fun has(
        table: String,
        record: StoredRecord,
    ) {
        Mockito.`when`(reader.find(table, record.firmId, record.id)).thenReturn(rows.toRow(record))
    }

    fun client(status: String = "client"): StoredRecord =
        aRecord(status).also { has(bg.taxfiller.practice.model.RecordTables.CLIENT_GROUP, it) }
}

/** The record storage of a change as Mockito mocks, with the real row mapper. */
class StoreMocks {
    val reader: bg.taxfiller.practice.repository.RecordReader = Mockito.mock(bg.taxfiller.practice.repository.RecordReader::class.java)
    val writer: bg.taxfiller.practice.repository.RecordWriter = Mockito.mock(bg.taxfiller.practice.repository.RecordWriter::class.java)
    val rows =
        bg.taxfiller.practice.mapper
            .RecordRowMapper(Json.mapper)
    val activity: bg.taxfiller.records.ActivityLog = Mockito.mock(bg.taxfiller.records.ActivityLog::class.java)
    val store =
        bg.taxfiller.practice.service.RecordStore(
            reader,
            writer,
            rows,
            activity,
            Mockito.mock(bg.taxfiller.records.IdempotencyStore::class.java),
        )
}
