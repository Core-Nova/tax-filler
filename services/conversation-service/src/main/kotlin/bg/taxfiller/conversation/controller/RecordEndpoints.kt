package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.TransitionRequest
import bg.taxfiller.conversation.mapper.RecordDtoMapper
import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.RecordKind
import bg.taxfiller.conversation.model.RecordQuery
import bg.taxfiller.conversation.model.RecordView
import bg.taxfiller.conversation.model.ValidationFailedException
import bg.taxfiller.conversation.service.CreateCommand
import bg.taxfiller.conversation.service.MoveCommand
import bg.taxfiller.conversation.service.RecordCommandService
import bg.taxfiller.conversation.service.RecordQueryService
import bg.taxfiller.conversation.service.RecordTransitionService
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import java.util.UUID

/** One record of one type, named by a `/{id}` route, and who asks. */
data class Target(
    val kind: RecordKind,
    val principal: Principal,
    val id: UUID,
)

/**
 * The HTTP side every record controller shares: caller, `Idempotency-Key`, `ETag`, status codes and the envelope of
 * the type's `*Data` class [D]. Each controller keeps its own paths and `@Requires`, so the permission matrix reads
 * them as written.
 */
class RecordEndpoints(
    private val queries: RecordQueryService,
    private val commands: RecordCommandService,
    private val transitions: RecordTransitionService,
    val mapper: RecordDtoMapper,
) {
    fun <D> list(
        kind: RecordKind,
        principal: Principal,
        query: RecordQuery,
        dataClass: Class<D>,
    ): RecordPage<D> = mapper.page(queries.list(kind, mapper.caller(principal), query), dataClass)

    fun <D> get(
        target: Target,
        dataClass: Class<D>,
    ): ResponseEntity<RecordEnvelope<D>> = ok(queries.get(target.kind, mapper.caller(target.principal), target.id), dataClass)

    /** A create with its `Idempotency-Key`; [creator] makes the record (the shared create unless the type has its own). */
    fun <D : Any> create(
        kind: RecordKind,
        principal: Principal,
        idempotencyKey: String?,
        body: D,
        creator: (Caller, CreateCommand) -> RecordView = { caller, command -> commands.create(kind, caller, command) },
    ): ResponseEntity<RecordEnvelope<D>> {
        val command = CreateCommand(key(idempotencyKey), mapper.requestText(body), mapper.data(body))
        val view = creator(mapper.caller(principal), command)
        return ResponseEntity
            .status(HttpStatus.CREATED)
            .eTag(IfMatch.etag(view.record.version))
            .body(mapper.envelope(view, body.javaClass))
    }

    fun <D> edit(
        target: Target,
        ifMatch: String?,
        patch: JsonNode,
        dataClass: Class<D>,
    ): ResponseEntity<RecordEnvelope<D>> =
        ok(commands.edit(target.kind, mapper.caller(target.principal), target.id, ifMatch, patch), dataClass)

    fun <D> move(
        target: Target,
        ifMatch: String?,
        body: TransitionRequest,
        dataClass: Class<D>,
    ): ResponseEntity<RecordEnvelope<D>> {
        val command = MoveCommand(body.to.orEmpty(), body.input.orEmpty(), ifMatch)
        return ok(transitions.move(target.kind, mapper.caller(target.principal), target.id, command), dataClass)
    }

    fun delete(
        target: Target,
        ifMatch: String?,
    ): ResponseEntity<Void> {
        commands.delete(target.kind, mapper.caller(target.principal), target.id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    fun history(
        target: Target,
        limit: Int?,
        cursor: String?,
    ): HistoryPage {
        val page = RecordQuery(limit = limit ?: RecordQuery.DEFAULT_LIMIT, cursor = cursor)
        return queries.history(target.kind, mapper.caller(target.principal), target.id, page)
    }

    /** The `Idempotency-Key` header as a UUID: 400 `validation_failed` when it is missing or not one. */
    fun key(idempotencyKey: String?): UUID {
        val key = idempotencyKey ?: throw ValidationFailedException(IDEMPOTENCY_KEY, "required")
        return runCatching { UUID.fromString(key) }.getOrNull() ?: throw ValidationFailedException(IDEMPOTENCY_KEY, "invalid")
    }

    /** 200 with the record and its `ETag`, for a command that returns the record. */
    fun <D> ok(
        view: RecordView,
        dataClass: Class<D>,
    ): ResponseEntity<RecordEnvelope<D>> =
        ResponseEntity.ok().eTag(IfMatch.etag(view.record.version)).body(mapper.envelope(view, dataClass))

    private companion object {
        const val IDEMPOTENCY_KEY = "Idempotency-Key"
    }
}
