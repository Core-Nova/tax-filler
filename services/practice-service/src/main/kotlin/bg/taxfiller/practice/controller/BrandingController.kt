package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.BrandingBody
import bg.taxfiller.practice.dto.BrandingLogoRequest
import bg.taxfiller.practice.dto.BrandingUpdateRequest
import bg.taxfiller.practice.mapper.BrandingMapper
import bg.taxfiller.practice.model.BrandingChange
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.service.BrandingService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.time.Duration
import java.util.UUID

/**
 * The firm's portal branding (AF27, flag `firm.portal_branding`): members read it with `firm.read` and set it with
 * `firm.manage`; the portal and the invitation landing read it through `/v1/public/branding/{firmId}` without a token
 * (a firm's public face: name, colour, logo; nothing about its clients).
 */
@RestController
class BrandingController(
    private val branding: BrandingService,
    private val records: RecordEndpoints,
) {
    @GetMapping("/firm-branding")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): BrandingBody = BrandingMapper.body(branding.read(records.mapper.caller(principal)))

    @PutMapping("/firm-branding")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun put(
        principal: Principal,
        @Valid @RequestBody body: BrandingUpdateRequest,
    ): BrandingBody {
        val change = BrandingChange(body.displayName, body.accentColour)
        return BrandingMapper.body(branding.update(records.mapper.caller(principal), change))
    }

    @PutMapping("/firm-branding/logo")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun putLogo(
        principal: Principal,
        @Valid @RequestBody body: BrandingLogoRequest,
    ): BrandingBody {
        val bytes = BrandingMapper.bytesOf(body.data!!) ?: throw ValidationFailedException("data", "invalid")
        return BrandingMapper.body(branding.setLogo(records.mapper.caller(principal), body.contentType!!, bytes))
    }

    @DeleteMapping("/firm-branding/logo")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun deleteLogo(principal: Principal): BrandingBody = BrandingMapper.body(branding.removeLogo(records.mapper.caller(principal)))

    @GetMapping("/public/branding/{firmId}")
    @NoPermission("a firm's public face (name, colour, logo) for its portal and invitation landing; no client data")
    fun publicView(
        @PathVariable firmId: UUID,
    ): ResponseEntity<BrandingBody> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.maxAge(Duration.ofMinutes(PUBLIC_CACHE_MINUTES)).cachePublic())
            .body(BrandingMapper.body(branding.publicView(firmId)))

    private companion object {
        const val PUBLIC_CACHE_MINUTES = 5L
    }
}
