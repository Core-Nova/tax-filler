package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.ChargeInput
import bg.taxfiller.billing.dto.PaymentAttemptData
import bg.taxfiller.billing.dto.PaymentAttemptList
import bg.taxfiller.billing.dto.SavedMethodInput
import bg.taxfiller.billing.dto.SavedMethodList
import bg.taxfiller.billing.dto.SavedMethodSetup
import bg.taxfiller.billing.mapper.SavedMethodDtoMapper
import bg.taxfiller.billing.service.SavedMethodCharges
import bg.taxfiller.billing.service.SavedMethodService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * A client group's saved payment methods as its portal contacts manage them, and paying an invoice with one (AF40):
 * `/v1/portal/payment-methods`, `/v1/portal/invoices/{id}/charges`, `/v1/portal/invoices/{id}/attempts`.
 */
@RestController
class SavedMethodController(
    private val records: RecordEndpoints,
    private val methods: SavedMethodService,
    private val charges: SavedMethodCharges,
    private val mapper: SavedMethodDtoMapper,
) {
    @GetMapping("/portal/payment-methods")
    @DecidedInService("portal.read", reason = "a list: each client group the contact has portal access to is decided on its own")
    fun list(principal: Principal): SavedMethodList = mapper.list(methods.list(records.mapper.caller(principal)))

    @PostMapping("/portal/payment-methods")
    @DecidedInService("portal.pay", reason = "the client group is named in the body; decided in the service on that group")
    fun setup(
        principal: Principal,
        @Valid @RequestBody body: SavedMethodInput,
    ): ResponseEntity<SavedMethodSetup> {
        val view = methods.setup(records.mapper.caller(principal), body.clientId!!, body.kind!!)
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.setup(view))
    }

    @DeleteMapping("/portal/payment-methods/{id}")
    @DecidedInService("portal.pay", reason = "decided in the service on the method's client group")
    fun remove(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<Void> {
        methods.remove(records.mapper.caller(principal), id)
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/portal/invoices/{id}/charges")
    @Requires("portal.pay", resource = "invoice")
    fun charge(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: ChargeInput,
    ): ResponseEntity<PaymentAttemptData> {
        val attempt = charges.charge(records.mapper.caller(principal), id, body.paymentMethodId!!, records.key(idempotencyKey))
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(mapper.attempt(attempt))
    }

    @GetMapping("/portal/invoices/{id}/attempts")
    @Requires("portal.read", resource = "invoice")
    fun attempts(
        principal: Principal,
        @PathVariable id: UUID,
    ): PaymentAttemptList = mapper.attempts(charges.attempts(records.mapper.caller(principal), id))
}
