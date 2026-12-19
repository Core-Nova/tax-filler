package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.service.DeliveryStatusService
import bg.taxfiller.security.authz.NoPermission
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The mail provider's delivery-event webhook (AX08, `POST /v1/inbound/delivery-events`): no token; the body is taken as
 * sent, since the signature (under its own secret) covers its exact bytes. 202 whatever became of each event (applied,
 * a repeat, ignored by precedence, or naming a message this service does not know).
 */
@RestController
@RequestMapping("/inbound")
class DeliveryEventController(
    private val delivery: DeliveryStatusService,
) {
    @PostMapping("/delivery-events", consumes = [MediaType.APPLICATION_JSON_VALUE])
    @NoPermission("provider delivery webhook, signature checked")
    fun receive(
        @RequestHeader("X-Signature", required = false) signature: String?,
        @RequestHeader("X-Timestamp", required = false) timestamp: String?,
        @RequestBody body: ByteArray,
    ): ResponseEntity<Void> {
        delivery.receive(signature, timestamp, body)
        return ResponseEntity.accepted().build()
    }
}
