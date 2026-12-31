package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.FirmLegalDetailsBody
import bg.taxfiller.practice.dto.FirmLegalDetailsUpdateRequest
import bg.taxfiller.practice.mapper.LegalDetailsMapper
import bg.taxfiller.practice.model.FirmLegalDetails
import bg.taxfiller.practice.service.LegalDetailsService
import bg.taxfiller.records.IfMatch
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController

/** The firm's legal details (V45): read with `firm.read`, set with `firm.manage`. */
@RestController
class LegalDetailsController(
    private val details: LegalDetailsService,
    private val records: RecordEndpoints,
) {
    @GetMapping("/firm-legal-details")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(principal: Principal): ResponseEntity<FirmLegalDetailsBody> = answer(details.read(records.mapper.caller(principal)))

    @PutMapping("/firm-legal-details")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun put(
        principal: Principal,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: FirmLegalDetailsUpdateRequest,
    ): ResponseEntity<FirmLegalDetailsBody> =
        answer(details.update(records.mapper.caller(principal), LegalDetailsMapper.change(body), ifMatch))

    private fun answer(details: FirmLegalDetails): ResponseEntity<FirmLegalDetailsBody> {
        val ok = ResponseEntity.ok()
        if (details.version > 0) ok.eTag(IfMatch.etag(details.version))
        return ok.body(LegalDetailsMapper.body(details))
    }
}
