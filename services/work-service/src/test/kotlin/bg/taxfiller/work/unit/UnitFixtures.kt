package bg.taxfiller.work.unit

import bg.taxfiller.security.Principal
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.service.FirmTransactions
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers
import org.mockito.Mockito
import java.time.Instant
import java.util.UUID

/** Shared builders for the unit tests of work-service (no Spring context, no database). Every id is random, nothing is a real person's. */
object Json {
    val mapper: ObjectMapper =
        ObjectMapper().findAndRegisterModules().disable(
            com.fasterxml.jackson.databind.SerializationFeature.WRITE_DATES_AS_TIMESTAMPS,
        )

    fun obj(text: String = "{}"): ObjectNode = mapper.readTree(text) as ObjectNode
}

val FIRM: UUID = UUID.fromString("00000000-0000-0000-0000-00000000f1f1")
val NOW: Instant = Instant.parse("2027-03-01T09:00:00Z")

/** A member of the firm holding [roles] (firm role keys, `partner`, `accountant`, `assistant`). */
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
    clientId: UUID? = UUID.randomUUID(),
    id: UUID = UUID.randomUUID(),
    version: Int = 1,
) = StoredRecord(id, FIRM, clientId, version, status, Json.obj(data), NOW, NOW)

fun contextOf(
    caller: Caller,
    record: StoredRecord,
    input: Map<String, Any?> = emptyMap(),
    sole: Boolean = false,
) = TransitionContext(caller, record, input) { sole }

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
fun bg.taxfiller.work.model.ValidationFailedException.problems(): List<Pair<String, String>> =
    (extensions["errors"] as List<Map<String, String>>).map { it.getValue("field") to it.getValue("code") }

/** Client references that allow every caller (the real decision function is tested in libs/security). */
fun allowingClients(): bg.taxfiller.work.service.ClientReferences =
    clientsAnswering(
        bg.taxfiller.security.authz.Decision
            .Allow(
                bg.taxfiller.security.authz.RelationshipKind.entries
                    .first(),
                "partner",
            ),
    )

/** Client references that refuse with [reason]. */
fun denyingClients(reason: bg.taxfiller.security.authz.DenyReason): bg.taxfiller.work.service.ClientReferences =
    clientsAnswering(
        bg.taxfiller.security.authz.Decision
            .Deny(reason),
    )

private fun clientsAnswering(decision: bg.taxfiller.security.authz.Decision): bg.taxfiller.work.service.ClientReferences {
    val guard = Mockito.mock(bg.taxfiller.web.authz.PermissionGuard::class.java)
    Mockito.`when`(guard.decide(anyK(), anyK(), anyK())).thenReturn(decision)
    return bg.taxfiller.work.service
        .ClientReferences(guard)
}

/** The storage of a record change as Mockito mocks, with the real row mapper. */
class MockStore {
    val reader: bg.taxfiller.work.repository.RecordReader = Mockito.mock(bg.taxfiller.work.repository.RecordReader::class.java)
    val writer: bg.taxfiller.work.repository.RecordWriter = Mockito.mock(bg.taxfiller.work.repository.RecordWriter::class.java)
    val rows =
        bg.taxfiller.work.mapper
            .RecordRowMapper(Json.mapper)
    val activity: bg.taxfiller.records.ActivityLog = Mockito.mock(bg.taxfiller.records.ActivityLog::class.java)
    val store =
        bg.taxfiller.work.service.RecordStore(
            reader,
            writer,
            rows,
            activity,
            Mockito.mock(bg.taxfiller.records.IdempotencyStore::class.java),
        )

    /** Makes [record] what `find` and `findForUpdate` of its table answer. */
    fun has(
        table: String,
        record: StoredRecord,
    ) {
        val row = rows.toRow(record)
        Mockito.`when`(reader.find(table, record.firmId, record.id)).thenReturn(row)
        Mockito.`when`(reader.findForUpdate(table, record.firmId, record.id)).thenReturn(row)
    }
}
