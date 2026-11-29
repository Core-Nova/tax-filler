package bg.taxfiller.filing.controller

import bg.taxfiller.filing.dto.ChildrenDeclarationResponse
import bg.taxfiller.filing.dto.DetailsResponse
import bg.taxfiller.filing.dto.PutDetailsRequest
import bg.taxfiller.filing.mapper.DetailsDtoMapper
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.service.TaxpayerDetailsService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.servlet.http.HttpServletResponse
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** "Your details" of a case. Responses carry personal data and are never cached. */
@RestController
class TaxpayerDetailsController(
    private val service: TaxpayerDetailsService,
    private val mapper: DetailsDtoMapper,
) {
    @GetMapping("/cases/{id}/details")
    @Requires("case.read", resource = CaseResources.CASE)
    fun get(
        @PathVariable id: UUID,
        @RequestParam(name = "reveal", required = false) reveal: String?,
        principal: Principal,
        response: HttpServletResponse,
    ): DetailsResponse {
        response.setHeader("Cache-Control", "no-store")
        return mapper.toResponse(service.get(id, principal, reveal == REVEAL_EGN))
    }

    /** For forms 2005 and 2006 (submission-service): the declarant and the children, numbers whole for the owner in person. */
    @GetMapping("/cases/{id}/details/children")
    @Requires("case.read", resource = CaseResources.CASE)
    fun children(
        @PathVariable id: UUID,
        principal: Principal,
        response: HttpServletResponse,
    ): ChildrenDeclarationResponse {
        response.setHeader("Cache-Control", "no-store")
        return mapper.toResponse(service.declarations(id, principal))
    }

    @PutMapping("/cases/{id}/details")
    @Requires("case.write", resource = CaseResources.CASE)
    fun put(
        @PathVariable id: UUID,
        @RequestBody body: PutDetailsRequest,
        @RequestHeader(name = "If-Match", required = false) ifMatch: String?,
        principal: Principal,
        response: HttpServletResponse,
    ): DetailsResponse {
        response.setHeader("Cache-Control", "no-store")
        return mapper.toResponse(service.save(id, mapper.toInput(body), ifMatch?.trim('"')?.toIntOrNull(), principal))
    }

    private companion object {
        const val REVEAL_EGN = "egn"
    }
}
