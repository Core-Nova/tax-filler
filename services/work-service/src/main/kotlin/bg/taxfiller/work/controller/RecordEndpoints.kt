package bg.taxfiller.work.controller

import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.work.dto.BulkRequest
import bg.taxfiller.work.dto.BulkResult
import bg.taxfiller.work.dto.TransitionRequest
import bg.taxfiller.work.mapper.RecordDtoMapper
import bg.taxfiller.work.model.RecordKind
import bg.taxfiller.work.model.RecordQuery
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.service.BulkCommand
import bg.taxfiller.work.service.BulkService
import bg.taxfiller.work.service.CreateCommand
import bg.taxfiller.work.service.MoveCommand
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordQueryService
import bg.taxfiller.work.service.RecordTransitionService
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
    private val bulk: BulkService,
    val mapper: RecordDtoMapper,
) {
    /** `POST /v1/{records}/bulk`: per-id results. */
    fun bulk(
        kind: RecordKind,
        principal: Principal,
        body: BulkRequest,
    ): BulkResult {
        val command = BulkCommand(body.ids.orEmpty(), body.action.orEmpty(), body.input.orEmpty())
        return mapper.bulk(bulk.run(kind, mapper.caller(principal), command))
    }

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

    fun <D : Any> create(
        kind: RecordKind,
        principal: Principal,
        idempotencyKey: String?,
        body: D,
    ): ResponseEntity<RecordEnvelope<D>> {
        val key = idempotencyKey ?: throw ValidationFailedException(IDEMPOTENCY_KEY, "required")
        val uuid = runCatching { UUID.fromString(key) }.getOrNull() ?: throw ValidationFailedException(IDEMPOTENCY_KEY, "invalid")
        val command = CreateCommand(uuid, mapper.requestText(body), mapper.data(body))
        val view = commands.create(kind, mapper.caller(principal), command)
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
