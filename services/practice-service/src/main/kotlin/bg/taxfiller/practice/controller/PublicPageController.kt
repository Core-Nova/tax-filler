package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.FirmPublicPageBody
import bg.taxfiller.practice.dto.FirmPublicPageUpdateRequest
import bg.taxfiller.practice.dto.IndividualProposalRequest
import bg.taxfiller.practice.dto.ProposalData
import bg.taxfiller.practice.dto.PublicFirmPageBody
import bg.taxfiller.practice.dto.PublicFirmSlugBody
import bg.taxfiller.practice.mapper.PublicPageMapper
import bg.taxfiller.practice.model.PublicPageView
import bg.taxfiller.practice.service.IndividualProposalService
import bg.taxfiller.practice.service.PublicPageService
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.time.Duration
import java.util.UUID

/**
 * The firm's public page (AF56, flag `portal.public_page`): members read it with `firm.read` and set it with
 * `firm.manage`; anyone reads an open page at its address without a token (the BFF, for the page and its sign-up form).
 * AF62: the individual proposal for a client group that came through it (`proposal.write`).
 */
@RestController
class PublicPageController(
    private val pages: PublicPageService,
    private val proposals: IndividualProposalService,
    private val records: RecordEndpoints,
) {
    @GetMapping("/public-page")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): ResponseEntity<FirmPublicPageBody> = page(pages.read(records.mapper.caller(principal)))

    @PutMapping("/public-page")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun put(
        principal: Principal,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: FirmPublicPageUpdateRequest,
    ): ResponseEntity<FirmPublicPageBody> = page(pages.update(records.mapper.caller(principal), PublicPageMapper.change(body), ifMatch))

    @GetMapping("/public/firms/{slug}")
    @NoPermission("a firm's open public page (its texts, live services and default fees, branding); no client data")
    fun publicView(
        @PathVariable slug: String,
    ): ResponseEntity<PublicFirmPageBody> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.maxAge(Duration.ofSeconds(PUBLIC_CACHE_SECONDS)).cachePublic())
            .body(PublicPageMapper.publicBody(pages.publicView(slug)))

    @GetMapping("/public/firms/by-id/{firmId}")
    @NoPermission("the address (slug) of a firm's open public page, for identity's join link by firm id; nothing else")
    fun publicSlug(
        @PathVariable firmId: String,
    ): ResponseEntity<PublicFirmSlugBody> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.maxAge(Duration.ofSeconds(PUBLIC_CACHE_SECONDS)).cachePublic())
            .body(PublicFirmSlugBody(pages.slugOf(firmId)))

    @PostMapping("/clients/{id}/individual-proposal")
    @Requires("proposal.write", resource = "client")
    fun individualProposal(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: IndividualProposalRequest,
    ): ResponseEntity<RecordEnvelope<ProposalData>> {
        val view = proposals.create(records.mapper.caller(principal), id, body.year!!)
        return ResponseEntity
            .status(HttpStatus.CREATED)
            .eTag(IfMatch.etag(view.record.version))
            .body(records.mapper.envelope(view, ProposalData::class.java))
    }

    private fun page(view: PublicPageView): ResponseEntity<FirmPublicPageBody> {
        val ok = ResponseEntity.ok()
        if (view.page.version > 0) ok.eTag(IfMatch.etag(view.page.version))
        return ok.body(PublicPageMapper.body(view))
    }

    private companion object {
        const val PUBLIC_CACHE_SECONDS = 60L
    }
}
