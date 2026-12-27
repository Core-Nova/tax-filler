package bg.taxfiller.accounting.controller.payroll

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.TransitionRequest
import bg.taxfiller.accounting.dto.payroll.PayrollPersonData
import bg.taxfiller.accounting.dto.payroll.PayrollPersonSummary
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.payroll.PayrollDtoMapper
import bg.taxfiller.accounting.model.payroll.PayrollFilter
import bg.taxfiller.accounting.model.payroll.PayrollPerson
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.payroll.PayrollRecordService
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

/** The people who work for client employers (`/v1/payroll/people`). Lists name nobody's identifier or health. */
@RestController
@RequestMapping("/payroll/people")
class PayrollPersonController(
    private val people: PayrollRecordService<PayrollPerson>,
    private val requests: RequestMapper,
    private val mapper: PayrollDtoMapper,
) {
    @GetMapping
    @Requires("accounting.payroll.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
    ): RecordPage<PayrollPersonSummary> {
        val query = requests.query(params, people.statuses)
        val filter = PayrollFilter()
        return requests.page(people.list(requests.caller(principal), query, filter, open = false), mapper::summary)
    }

    @PostMapping
    @Requires("accounting.payroll.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody body: JsonNode,
    ): ResponseEntity<RecordEnvelope<PayrollPersonData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        val data = mapper.read(PayrollPerson::class.java, body)
        return created(mapper.person(people.create(requests.caller(principal), request, data, mapper.entityOf(body))))
    }

    @GetMapping("/{id}")
    @Requires("accounting.payroll.read", resource = "payroll_person")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<PayrollPersonData>> = ok(mapper.person(people.get(requests.caller(principal), id)))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.payroll.write", resource = "payroll_person")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<PayrollPersonData>> = ok(mapper.person(people.edit(requests.caller(principal), id, ifMatch, patch)))

    @DeleteMapping("/{id}")
    @Requires("accounting.payroll.write", resource = "payroll_person")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        people.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{id}/transitions")
    @Requires("accounting.payroll.write", resource = "payroll_person")
    fun move(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: TransitionRequest,
    ): ResponseEntity<RecordEnvelope<PayrollPersonData>> {
        val command = MoveCommand(body.to!!, body.input.orEmpty(), ifMatch)
        return ok(mapper.person(people.move(requests.caller(principal), id, command)))
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.payroll.read", resource = "payroll_person")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = people.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
