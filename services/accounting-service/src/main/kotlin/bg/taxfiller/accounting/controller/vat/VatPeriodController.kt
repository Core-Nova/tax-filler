package bg.taxfiller.accounting.controller.vat

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.vat.VatPeriodCreate
import bg.taxfiller.accounting.dto.vat.VatPeriodData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.vat.VatDtoMapper
import bg.taxfiller.accounting.model.vat.PeriodStatus
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.vat.PeriodMoves
import bg.taxfiller.accounting.service.vat.PeriodService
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

/** VAT months (`/v1/vat/periods`): open one, enter its figures, check, approve, close, file and reopen it. */
@RestController
@RequestMapping("/vat/periods")
class VatPeriodController(
    private val periods: PeriodService,
    private val moves: PeriodMoves,
    private val requests: RequestMapper,
    private val mapper: VatDtoMapper,
) {
    @GetMapping
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
    ): RecordPage<VatPeriodData> {
        val query = requests.query(params, PeriodStatus.MACHINE.statuses)
        return requests.page(periods.list(requests.caller(principal), query), mapper::period)
    }

    @PostMapping
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: VatPeriodCreate,
    ): ResponseEntity<RecordEnvelope<VatPeriodData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        return created(mapper.period(periods.create(requests.caller(principal), request, body.entityId!!, body.period!!)))
    }

    @GetMapping("/{id}")
    @Requires("accounting.read", resource = "vat_period")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<VatPeriodData>> = ok(mapper.period(periods.get(requests.caller(principal), id)))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.write", resource = "vat_period")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<VatPeriodData>> = ok(mapper.period(periods.edit(requests.caller(principal), id, ifMatch, patch)))

    @DeleteMapping("/{id}")
    @Requires("accounting.write", resource = "vat_period")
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
    @Requires("accounting.write", resource = "vat_period")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<VatPeriodData>> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return ok(mapper.period(moves.move(requests.caller(principal), id, command)))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.read", resource = "vat_period")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = periods.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
