package bg.taxfiller.accounting.controller.books

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.books.BookPeriodData
import bg.taxfiller.accounting.dto.books.BookPeriodViewData
import bg.taxfiller.accounting.dto.books.BookSnapshotList
import bg.taxfiller.accounting.dto.books.BookYearCreate
import bg.taxfiller.accounting.dto.books.BookYearPatch
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.books.BookReadMapper
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.books.BookPeriodService
import bg.taxfiller.accounting.service.books.BookRules
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.beans.factory.annotation.Qualifier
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

/** The years of the books (`/v1/books/years`): the checklist, the closing and the note that the reports were filed. */
@RestController
@RequestMapping("/books/years")
class BookYearController(
    @param:Qualifier("bookYears") private val periods: BookPeriodService,
    private val requests: RequestMapper,
    private val mapper: BookReadMapper,
) {
    @GetMapping
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
    ): RecordPage<BookPeriodData> {
        val query = requests.query(params, periods.statuses)
        return requests.page(periods.list(requests.caller(principal), query), mapper::period)
    }

    @PostMapping
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: BookYearCreate,
    ): ResponseEntity<RecordEnvelope<BookPeriodData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        val month = BookRules.yearEnd(body.year!!)
        return created(mapper.period(periods.create(requests.caller(principal), request, body.entityId!!, month)))
    }

    @GetMapping("/{id}")
    @Requires("accounting.read", resource = "book_year")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<BookPeriodData>> = ok(mapper.period(periods.get(requests.caller(principal), id)))

    /** Ticks the points of the checklist a person confirms; the body names all that are confirmed. */
    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.write", resource = "book_year")
    fun confirm(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: BookYearPatch,
    ): ResponseEntity<RecordEnvelope<BookPeriodData>> =
        ok(mapper.period(periods.confirm(requests.caller(principal), id, ifMatch, body.confirmed!!)))

    /** The checklist and the trial balance: as they are now, or of the last close. */
    @GetMapping("/{id}/view")
    @Requires("accounting.read", resource = "book_year")
    fun view(
        principal: Principal,
        @PathVariable id: UUID,
    ): BookPeriodViewData = mapper.view(periods.view(requests.caller(principal), id))

    @GetMapping("/{id}/snapshots")
    @Requires("accounting.read", resource = "book_year")
    fun snapshots(
        principal: Principal,
        @PathVariable id: UUID,
    ): BookSnapshotList = mapper.snapshots(periods.snapshots(requests.caller(principal), id))

    @DeleteMapping("/{id}")
    @Requires("accounting.write", resource = "book_year")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        periods.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    /** The move's own permission (`accounting.close` to approve, close, file and reopen) is checked with the move. */
    @PostMapping("/{id}/transitions")
    @Requires("accounting.write", resource = "book_year")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<BookPeriodData>> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return ok(mapper.period(periods.move(requests.caller(principal), id, command)))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.read", resource = "book_year")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = periods.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
