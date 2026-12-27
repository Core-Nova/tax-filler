package bg.taxfiller.accounting.controller.books

import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.books.BankMovementData
import bg.taxfiller.accounting.dto.books.BankMovementView
import bg.taxfiller.accounting.dto.books.BankStatementImport
import bg.taxfiller.accounting.dto.books.BankStatementImported
import bg.taxfiller.accounting.dto.books.MatchAccept
import bg.taxfiller.accounting.dto.books.MatchSuggestionList
import bg.taxfiller.accounting.dto.books.MatchUndo
import bg.taxfiller.accounting.dto.books.MovementListParams
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.books.BankDtoMapper
import bg.taxfiller.accounting.model.books.MovementFilter
import bg.taxfiller.accounting.model.books.MovementStatus
import bg.taxfiller.accounting.model.books.MovementView
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.books.MovementService
import bg.taxfiller.accounting.service.books.ReconciliationService
import bg.taxfiller.accounting.service.books.StatementImport
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Bank movements and what they are matched with (`/v1/books/bank-movements`). A match is a person's decision. */
@RestController
@RequestMapping("/books/bank-movements")
class BankMovementController(
    private val movements: MovementService,
    private val matches: ReconciliationService,
    private val requests: RequestMapper,
    private val mapper: BankDtoMapper,
) {
    @GetMapping
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
        filter: MovementListParams,
    ): RecordPage<BankMovementData> {
        val query = requests.query(params, MovementStatus.MACHINE.statuses)
        return requests.page(movements.list(requests.caller(principal), query, model(filter)), mapper::movement)
    }

    private fun model(params: MovementListParams) =
        MovementFilter(params.account, params.statement, requests.day(params.from, "from"), requests.day(params.to, "to"))

    /** The movements of a statement document-service read; those already there are left as they are. */
    @PostMapping
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun import(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: BankStatementImport,
    ): BankStatementImported {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        val statement = StatementImport(body.entityId!!, mapper.movements(body))
        val imported = movements.import(requests.caller(principal), request, statement)
        return BankStatementImported(imported.created, imported.known)
    }

    @GetMapping("/{id}")
    @Requires("accounting.read", resource = "bank_movement")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<BankMovementView> = seen(movements.get(requests.caller(principal), id))

    private fun seen(view: MovementView): ResponseEntity<BankMovementView> =
        ResponseEntity.ok().eTag(IfMatch.etag(view.record.record.version)).body(mapper.view(view))

    /** Open items the movement may pay, best first, with a score and why. */
    @GetMapping("/{id}/suggestions")
    @Requires("accounting.read", resource = "bank_movement")
    fun suggestions(
        principal: Principal,
        @PathVariable id: UUID,
    ): MatchSuggestionList = mapper.suggestions(matches.suggestions(requests.caller(principal), id))

    /** Settles the chosen items with the movement, in full or in part, by a draft entry. */
    @PostMapping("/{id}/matches")
    @Requires("accounting.write", resource = "bank_movement")
    fun accept(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: MatchAccept,
    ): ResponseEntity<BankMovementView> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        return seen(matches.accept(requests.caller(principal), id, ifMatch, request, mapper.parts(body)))
    }

    @PostMapping("/{id}/undo")
    @Requires("accounting.write", resource = "bank_movement")
    fun undo(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: MatchUndo,
    ): ResponseEntity<BankMovementView> = seen(matches.undo(requests.caller(principal), id, ifMatch, body.matchId!!, body.date))

    @DeleteMapping("/{id}")
    @Requires("accounting.write", resource = "bank_movement")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        movements.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{id}/transitions")
    @Requires("accounting.write", resource = "bank_movement")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<BankMovementView> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return seen(movements.move(requests.caller(principal), id, command))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.read", resource = "bank_movement")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = movements.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
