package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.NewsConsentBody
import bg.taxfiller.practice.dto.NewsConsentRequest
import bg.taxfiller.practice.model.ConsentDecision
import bg.taxfiller.practice.service.NewsConsentService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The portal contact's own consent to the firm's news (AF56, flag `portal.self_signup`; off: 404): read it, withdraw it
 * or give it again, for one client group.
 */
@RestController
class PortalNewsConsentController(
    private val consents: NewsConsentService,
    private val records: RecordEndpoints,
) {
    @GetMapping("/portal/news-consent")
    @DecidedInService("portal.read", reason = "the client group is named in the query (client), decided in NewsConsentService")
    fun read(
        principal: Principal,
        @RequestParam("client") client: UUID,
    ): NewsConsentBody = body(consents.read(records.mapper.caller(principal), client))

    @PutMapping("/portal/news-consent")
    @DecidedInService("portal.read", reason = "her own consent in the client group named in the query, decided in NewsConsentService")
    fun decide(
        principal: Principal,
        @RequestParam("client") client: UUID,
        @Valid @RequestBody body: NewsConsentRequest,
    ): NewsConsentBody = body(consents.decide(records.mapper.caller(principal), client, body.decision!!))

    private fun body(decision: ConsentDecision?): NewsConsentBody =
        NewsConsentBody(decision?.decision, decision?.textVersion, decision?.decidedAt)
}
