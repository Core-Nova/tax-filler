package bg.taxfiller.accounting.controller.payroll

import bg.taxfiller.accounting.controller.created
import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.RecordListParams
import bg.taxfiller.accounting.dto.payroll.PayrollCivilPaymentData
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.payroll.PayrollDtoMapper
import bg.taxfiller.accounting.model.payroll.CivilPayment
import bg.taxfiller.accounting.model.payroll.PayrollFilter
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.payroll.PayrollRecordService
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.MergePatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.records.RecordPage
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import com.fasterxml.jackson.databind.JsonNode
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

/** Payments under civil contracts (`/v1/payroll/civil-payments`), in the month they were paid. */
@RestController
@RequestMapping("/payroll/civil-payments")
class PayrollCivilPaymentController(
    private val payments: PayrollRecordService<CivilPayment>,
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
    ): RecordPage<PayrollCivilPaymentData> {
        val query = requests.query(params, payments.statuses)
        val filter = PayrollFilter(person = person, month = requests.month(month))
        return requests.page(payments.list(requests.caller(principal), query, filter), mapper::payment)
    }

    @PostMapping
    @Requires("accounting.payroll.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody body: JsonNode,
    ): ResponseEntity<RecordEnvelope<PayrollCivilPaymentData>> {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        val data = mapper.read(CivilPayment::class.java, body)
        return created(mapper.payment(payments.create(requests.caller(principal), request, data)))
    }

    @GetMapping("/{id}")
    @Requires("accounting.payroll.read", resource = "payroll_civil_payment")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<RecordEnvelope<PayrollCivilPaymentData>> = ok(mapper.payment(payments.get(requests.caller(principal), id)))

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("accounting.payroll.write", resource = "payroll_civil_payment")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<RecordEnvelope<PayrollCivilPaymentData>> =
        ok(mapper.payment(payments.edit(requests.caller(principal), id, ifMatch, patch)))

    @DeleteMapping("/{id}")
    @Requires("accounting.payroll.write", resource = "payroll_civil_payment")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        payments.delete(requests.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    @GetMapping("/{id}/history")
    @Requires("accounting.payroll.read", resource = "payroll_civil_payment")
    fun history(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) limit: Int?,
        @RequestParam(required = false) cursor: String?,
    ): HistoryPage = payments.history(requests.caller(principal), id, requests.limit(limit), cursor)
}
