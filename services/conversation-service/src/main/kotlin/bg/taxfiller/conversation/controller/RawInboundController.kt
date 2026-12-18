package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.service.RawMailWebhook
import bg.taxfiller.security.authz.NoPermission
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The mail relay's raw inbound webhook (AF14, `POST /v1/inbound/raw`, `message/rfc822`): no token; the relay's
 * signature over the time and the exact bytes is checked first. 202 for a new message and a repeat alike; 404 when no
 * recipient is a firm address with `firm.mail` on (the relay may bounce it).
 */
@RestController
@RequestMapping("/inbound")
class RawInboundController(
    private val webhook: RawMailWebhook,
) {
    @PostMapping("/raw", consumes = ["message/rfc822", "application/octet-stream"])
    @NoPermission("mail relay webhook, signature checked")
    fun receive(
        @RequestHeader("X-Signature", required = false) signature: String?,
        @RequestHeader("X-Timestamp", required = false) timestamp: String?,
        @RequestBody body: ByteArray,
    ): ResponseEntity<Void> {
        webhook.receive(signature, timestamp, body)
        return ResponseEntity.accepted().build()
    }
}
