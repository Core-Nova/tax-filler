package bg.taxfiller.accounting.controller.payroll

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.payroll.PayrollAmendment
import bg.taxfiller.accounting.dto.payroll.PayrollContractData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.payroll.PayrollDtoMapper
import bg.taxfiller.accounting.model.payroll.EmploymentContract
import bg.taxfiller.accounting.model.payroll.PayrollFilter
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.payroll.ContractAmendments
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

/** Employment contracts (`/v1/payroll/contracts`) with their terms by date; an agreement that changes one is added to it. */
@RestController
@RequestMapping("/payroll/contracts")
class PayrollContractController(
    private val contracts: PayrollRecordService<EmploymentContract>,
    private val amendments: ContractAmendments,
    private val requests: RequestMapper,
    private val mapper: PayrollDtoMapper,
) {
    @GetMapping
    @Requires("accounting.payroll.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: RecordListParams,
        @RequestParam person: UUID?,
        @RequestParam month: String?,
    ): RecordPage<PayrollContractData> {
        val query = requests.query(params, contracts.statuses)
        val filter = PayrollFilter(person = person, month = requests.month(month))
        return requests.page(contracts.list(requests.caller(principal), query, filter), mapper::contract)
    }

    @PostMapping
    @Requires("accounting.payroll.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody body: JsonNode,
    ): ResponseEntity<RecordEnvelope<PayrollContractData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        val data = mapper.read(EmploymentContract::class.java, body)
        return created(mapper.contract(contracts.create(requests.caller(principal), request, data)))
    }

    @GetMapping("/{id}")
    @Requires("accounting.payroll.read", resource = "payroll_contract")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<PayrollContractData>> = ok(mapper.contract(contracts.get(requests.caller(principal), id)))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.payroll.write", resource = "payroll_contract")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<PayrollContractData>> =
        ok(mapper.contract(contracts.edit(requests.caller(principal), id, ifMatch, patch)))

    @DeleteMapping("/{id}")
    @Requires("accounting.payroll.write", resource = "payroll_contract")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        contracts.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/{id}/amendments")
    @Requires("accounting.payroll.write", resource = "payroll_contract")
    fun amend(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: PayrollAmendment,
    ): ResponseEntity<RecordEnvelope<PayrollContractData>> =
        ok(mapper.contract(amendments.add(requests.caller(principal), id, ifMatch, body.from!!, body.changes!!)))

    @GetMapping("/{id}/history")
    @Requires("accounting.payroll.read", resource = "payroll_contract")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = contracts.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
