package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.PaymentRefundData
import bg.taxfiller.billing.dto.PaymentRefundInput
import bg.taxfiller.billing.dto.PaymentRefundList
import bg.taxfiller.billing.mapper.RefundDtoMapper
import bg.taxfiller.billing.service.PaymentRefundService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Refunds of provider payments of an invoice (AX10 leftover): `/v1/invoices/{id}/refunds`. */
@RestController
class PaymentRefundController(
    private val records: RecordEndpoints,
    private val refunds: PaymentRefundService,
    private val mapper: RefundDtoMapper,
) {
    @PostMapping("/invoices/{id}/refunds")
    @Requires("invoice.credit", resource = "invoice")
    fun refund(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: PaymentRefundInput,
    ): ResponseEntity<PaymentRefundData> {
        val refund = refunds.refund(records.mapper.caller(principal), id, mapper.ask(body), records.key(idempotencyKey))
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.refund(refund))
    }

    @GetMapping("/invoices/{id}/refunds")
    @Requires("invoice.read", resource = "invoice")
    fun list(
        principal: Principal,
        @PathVariable id: UUID,
    ): PaymentRefundList = mapper.list(refunds.list(records.mapper.caller(principal), id))
}
