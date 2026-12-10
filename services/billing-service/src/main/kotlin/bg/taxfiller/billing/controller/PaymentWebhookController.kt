package bg.taxfiller.billing.controller

import bg.taxfiller.billing.model.WebhookCall
import bg.taxfiller.billing.service.PaymentWebhookService
import bg.taxfiller.security.authz.NoPermission
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The payment provider's webhook (`POST /v1/webhooks/payments/{provider}`): no token; the body is taken as sent, since
 * the signature covers its exact bytes. 204 for a new event and for a repeat alike.
 */
@RestController
@RequestMapping("/webhooks/payments")
class PaymentWebhookController(
    private val webhook: PaymentWebhookService,
) {
    @PostMapping("/{provider}", consumes = [MediaType.APPLICATION_JSON_VALUE])
    @NoPermission("signed by the payment provider (HMAC over the body), checked by the service; no user token")
    fun receive(
        @PathVariable provider: String,
        @RequestHeader("X-Signature", required = false) signature: String?,
        @RequestHeader("X-Timestamp", required = false) timestamp: String?,
        @RequestBody body: ByteArray,
    ): ResponseEntity<Void> {
        webhook.receive(WebhookCall(provider, signature, timestamp, body))
        return ResponseEntity.noContent().build()
    }
}
