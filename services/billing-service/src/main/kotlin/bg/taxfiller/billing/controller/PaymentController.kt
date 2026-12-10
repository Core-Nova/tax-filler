package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.InvoiceData
import bg.taxfiller.billing.dto.PaymentInput
import bg.taxfiller.billing.dto.PaymentListParams
import bg.taxfiller.billing.dto.PaymentPage
import bg.taxfiller.billing.mapper.PaymentDtoMapper
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.PaymentQuery
import bg.taxfiller.billing.model.RecordQuery
import bg.taxfiller.billing.service.PaymentCommand
import bg.taxfiller.billing.service.PaymentService
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Payments (`/v1/invoices/{id}/payments`, `/v1/payments`) and payment reminders (`/v1/invoices/{id}/remind`). */
@RestController
class PaymentController(
    private val records: RecordEndpoints,
    private val payments: PaymentService,
    private val mapper: PaymentDtoMapper,
) {
    @PostMapping("/invoices/{id}/payments")
    @Requires("invoice.issue", resource = "invoice")
    fun record(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: PaymentInput,
    ): ResponseEntity<RecordEnvelope<InvoiceData>> {
        val target = records.change(Target(InvoiceKind, principal, id), ifMatch)
        val request = "$id:${records.mapper.requestText(body)}"
        val command = PaymentCommand(target, records.key(idempotencyKey), request, mapper.entry(body))
        return records.created(payments.record(command), InvoiceData::class.java)
    }

    @PostMapping("/invoices/{id}/remind")
    @Requires("invoice.issue", resource = "invoice")
    fun remind(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<Void> {
        payments.remind(records.mapper.caller(principal), id)
        return ResponseEntity.accepted().build()
    }

    @GetMapping("/payments")
    @Requires("invoice.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: PaymentListParams,
    ): PaymentPage {
        val query = PaymentQuery(params.client, params.invoice, params.limit ?: RecordQuery.DEFAULT_LIMIT, params.cursor)
        return mapper.page(payments.list(records.mapper.caller(principal), query))
    }
}
