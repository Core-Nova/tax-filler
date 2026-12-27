package bg.taxfiller.accounting.controller.books

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.books.EntryReversal
import bg.taxfiller.accounting.dto.books.JournalEntryData
import bg.taxfiller.accounting.dto.books.JournalListParams
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.books.BookDtoMapper
import bg.taxfiller.accounting.model.books.EntryInput
import bg.taxfiller.accounting.model.books.EntrySources
import bg.taxfiller.accounting.model.books.JournalFilter
import bg.taxfiller.accounting.model.books.JournalStatus
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.books.JournalService
import bg.taxfiller.accounting.service.books.TypedEntry
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import com.fasterxml.jackson.databind.JsonNode
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The journal (`/v1/books/entries`): type a draft, change it, post it, take a posted one back. */
@RestController
@RequestMapping("/books/entries")
class JournalController(
    private val journal: JournalService,
    private val requests: RequestMapper,
    private val mapper: BookDtoMapper,
) {
    @GetMapping
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
        filter: JournalListParams,
    ): RecordPage<JournalEntryData> {
        val query = requests.query(params, JournalStatus.MACHINE.statuses)
        return requests.page(journal.list(requests.caller(principal), query, model(filter)), mapper::entry)
    }

    private fun model(params: JournalListParams) =
        JournalFilter(params.source, requests.day(params.from, "from"), requests.day(params.to, "to"), params.account, params.q)

    @PostMapping
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody body: JsonNode,
    ): ResponseEntity<RecordEnvelope<JournalEntryData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        val source = body.path("source").textValue() ?: EntrySources.MANUAL
        val typed = TypedEntry(mapper.entityOf(body), source, mapper.read(EntryInput::class.java, body))
        return created(mapper.entry(journal.create(requests.caller(principal), request, typed)))
    }

    @GetMapping("/{id}")
    @Requires("accounting.read", resource = "journal_entry")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<JournalEntryData>> = ok(mapper.entry(journal.get(requests.caller(principal), id)))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.write", resource = "journal_entry")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<JournalEntryData>> = ok(mapper.entry(journal.edit(requests.caller(principal), id, ifMatch, patch)))

    /** Takes a posted entry back with a new posted one; the answer is the new one. */
    @PostMapping("/{id}/reversal")
    @Requires("accounting.write", resource = "journal_entry")
    fun reverse(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: EntryReversal,
    ): ResponseEntity<RecordEnvelope<JournalEntryData>> =
        created(mapper.entry(journal.reverse(requests.caller(principal), id, ifMatch, body.reason, body.date)))

    @DeleteMapping("/{id}")
    @Requires("accounting.write", resource = "journal_entry")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        journal.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{id}/transitions")
    @Requires("accounting.write", resource = "journal_entry")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<JournalEntryData>> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return ok(mapper.entry(journal.move(requests.caller(principal), id, command)))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.read", resource = "journal_entry")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = journal.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
