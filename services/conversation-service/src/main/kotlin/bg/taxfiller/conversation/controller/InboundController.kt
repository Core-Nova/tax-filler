package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.model.InboundCall
import bg.taxfiller.conversation.service.InboundMailService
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
 * The mail provider's inbound webhook (`POST /v1/inbound/{mailboxToken}`): no token; the body is taken as sent, since
 * the signature covers its exact bytes. 202 for a new message and for a repeat alike.
 */
@RestController
@RequestMapping("/inbound")
class InboundController(
    private val inbound: InboundMailService,
) {
    @PostMapping("/{mailboxToken}", consumes = [MediaType.APPLICATION_JSON_VALUE])
    @NoPermission("provider webhook, per-mailbox token and signature checked")
    fun receive(
        @PathVariable mailboxToken: String,
        @RequestHeader("X-Signature", required = false) signature: String?,
        @RequestHeader("X-Timestamp", required = false) timestamp: String?,
        @RequestBody body: ByteArray,
    ): ResponseEntity<Void> {
        inbound.receive(InboundCall(mailboxToken, signature, timestamp, body))
        return ResponseEntity.accepted().build()
    }
}
