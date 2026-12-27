package bg.taxfiller.accounting.controller.books

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.books.AccountListParams
import bg.taxfiller.accounting.dto.books.BookAccountData
import bg.taxfiller.accounting.dto.books.ChartStart
import bg.taxfiller.accounting.dto.books.ChartStarted
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.books.BookDtoMapper
import bg.taxfiller.accounting.model.books.AccountFilter
import bg.taxfiller.accounting.model.books.BookAccount
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.books.AccountConditions
import bg.taxfiller.accounting.service.books.BookRecordService
import bg.taxfiller.accounting.service.books.ChartStarter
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

/** The charts of accounts of client companies (`/v1/books/accounts`). */
@RestController
@RequestMapping("/books/accounts")
class BookAccountController(
    private val accounts: BookRecordService<BookAccount>,
    private val starter: ChartStarter,
    private val requests: RequestMapper,
    private val mapper: BookDtoMapper,
) {
    @GetMapping
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
        filter: AccountListParams,
    ): RecordPage<BookAccountData> {
        val query = requests.query(params, accounts.statuses)
        return requests.page(accounts.list(requests.caller(principal), query, AccountConditions.of(filter.model())), mapper::account)
    }

    private fun AccountListParams.model() = AccountFilter(type, role, q)

    @PostMapping
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody body: JsonNode,
    ): ResponseEntity<RecordEnvelope<BookAccountData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        val data = mapper.read(BookAccount::class.java, body)
        return created(mapper.account(accounts.create(requests.caller(principal), request, mapper.entityOf(body), data)))
    }

    /** Adds the accounts of the module's neutral list the company has not yet; the same call again adds nothing. */
    @PostMapping("/start")
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun start(
        principal: Principal,
        @Valid @RequestBody body: ChartStart,
    ): ChartStarted = ChartStarted(starter.start(requests.caller(principal), body.entityId!!))

    @GetMapping("/{id}")
    @Requires("accounting.read", resource = "book_account")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<BookAccountData>> = ok(mapper.account(accounts.get(requests.caller(principal), id)))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.write", resource = "book_account")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<BookAccountData>> = ok(mapper.account(accounts.edit(requests.caller(principal), id, ifMatch, patch)))

    @DeleteMapping("/{id}")
    @Requires("accounting.write", resource = "book_account")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        accounts.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{id}/transitions")
    @Requires("accounting.write", resource = "book_account")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<BookAccountData>> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return ok(mapper.account(accounts.move(requests.caller(principal), id, command)))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.read", resource = "book_account")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = accounts.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
