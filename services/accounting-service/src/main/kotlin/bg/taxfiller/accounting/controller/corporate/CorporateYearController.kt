package bg.taxfiller.accounting.controller.corporate

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.corporate.CorporateYearCreate
import bg.taxfiller.accounting.dto.corporate.CorporateYearData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.corporate.CorporateDtoMapper
import bg.taxfiller.accounting.model.corporate.CorporateYearStatus
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.corporate.CorporateYearMoves
import bg.taxfiller.accounting.service.corporate.CorporateYearService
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

/** Company tax years (`/v1/corporate/years`): open one, enter its figures, check, approve, close, file and reopen it. */
@RestController
@RequestMapping("/corporate/years")
class CorporateYearController(
    private val years: CorporateYearService,
    private val moves: CorporateYearMoves,
    private val requests: RequestMapper,
    private val mapper: CorporateDtoMapper,
) {
    @GetMapping
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
    ): RecordPage<CorporateYearData> {
        val query = requests.query(params, CorporateYearStatus.MACHINE.statuses)
        return requests.page(years.list(requests.caller(principal), query), mapper::year)
    }

    @PostMapping
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: CorporateYearCreate,
    ): ResponseEntity<RecordEnvelope<CorporateYearData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        return created(mapper.year(years.create(requests.caller(principal), request, body.entityId!!, body.taxYear!!)))
    }

    @GetMapping("/{id}")
    @Requires("accounting.read", resource = "corporate_year")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<CorporateYearData>> = ok(mapper.year(years.get(requests.caller(principal), id)))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.write", resource = "corporate_year")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<CorporateYearData>> = ok(mapper.year(years.edit(requests.caller(principal), id, ifMatch, patch)))

    @DeleteMapping("/{id}")
    @Requires("accounting.write", resource = "corporate_year")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        years.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    /** The move's own permission (`accounting.close` to approve, close, file and reopen) is checked with the move. */
    @PostMapping("/{id}/transitions")
    @Requires("accounting.write", resource = "corporate_year")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<CorporateYearData>> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return ok(mapper.year(moves.move(requests.caller(principal), id, command)))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.read", resource = "corporate_year")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = years.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
