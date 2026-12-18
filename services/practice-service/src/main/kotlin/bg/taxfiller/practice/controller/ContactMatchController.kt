package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.ContactMatchBody
import bg.taxfiller.practice.dto.ContactMatchRequest
import bg.taxfiller.practice.service.ContactMatchService
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.ServiceCall
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * For conversation-service only (AF14, P06): the client contacts an inbound mail sender's address belongs to. A POST so
 * the address is in the body, never in a URL or an access log. Not routed by the gateway.
 */
@RestController
class ContactMatchController(
    private val service: ContactMatchService,
) {
    @PostMapping("/internal/contact-matches")
    @NoPermission("services only: a client-credentials token with the scope contacts:match")
    @ServiceCall(scope = Scopes.CONTACTS_MATCH)
    fun match(
        @Valid @RequestBody body: ContactMatchRequest,
    ): ContactMatchBody = ContactMatchBody(service.match(body.firmId!!, body.email!!))
}
