package bg.taxfiller.accounting.controller.payroll

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.payroll.PayrollRunCreate
import bg.taxfiller.accounting.dto.payroll.PayrollRunData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.payroll.RunDtoMapper
import bg.taxfiller.accounting.model.payroll.RunStatus
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.payroll.RunMoves
import bg.taxfiller.accounting.service.payroll.RunService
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

/** Payroll months (`/v1/payroll/runs`): open one, enter its figures, check, approve, close, file and reopen it. */
@RestController
@RequestMapping("/payroll/runs")
class PayrollRunController(
    private val runs: RunService,
    private val moves: RunMoves,
    private val requests: RequestMapper,
    private val mapper: RunDtoMapper,
) {
    @GetMapping
    @Requires("accounting.payroll.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
    ): RecordPage<PayrollRunData> {
        val query = requests.query(params, RunStatus.MACHINE.statuses)
        return requests.page(runs.list(requests.caller(principal), query), mapper::run)
    }

    @PostMapping
    @Requires("accounting.payroll.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: PayrollRunCreate,
    ): ResponseEntity<RecordEnvelope<PayrollRunData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        return created(mapper.run(runs.create(requests.caller(principal), request, body.entityId!!, body.period!!)))
    }

    @GetMapping("/{id}")
    @Requires("accounting.payroll.read", resource = "payroll_run")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<PayrollRunData>> = ok(mapper.run(runs.get(requests.caller(principal), id)))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.payroll.write", resource = "payroll_run")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<PayrollRunData>> = ok(mapper.run(runs.edit(requests.caller(principal), id, ifMatch, patch)))

    @DeleteMapping("/{id}")
    @Requires("accounting.payroll.write", resource = "payroll_run")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        runs.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    /** The move's own permission (`accounting.payroll.close` to approve, close, file and reopen) is checked with the move. */
    @PostMapping("/{id}/transitions")
    @Requires("accounting.payroll.write", resource = "payroll_run")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<PayrollRunData>> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return ok(mapper.run(moves.move(requests.caller(principal), id, command)))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.payroll.read", resource = "payroll_run")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = runs.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
