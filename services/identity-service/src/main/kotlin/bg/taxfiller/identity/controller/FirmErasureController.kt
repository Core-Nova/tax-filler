package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.FirmErasureDto
import bg.taxfiller.identity.dto.FirmErasureListDto
import bg.taxfiller.identity.dto.FirmErasureRequestBody
import bg.taxfiller.identity.mapper.FirmErasureMapper
import bg.taxfiller.identity.model.DataHandover
import bg.taxfiller.identity.service.FirmErasureProgressService
import bg.taxfiller.identity.service.FirmErasureRequestService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/** The deletion of the active firm or of one of its client groups, by its partners, and its state for staff (V48, ADR 0007). */
@RestController
class FirmErasureController(
    private val requests: FirmErasureRequestService,
    private val progress: FirmErasureProgressService,
    private val mapper: FirmErasureMapper,
) {
    @GetMapping("/firms/current/erasure-requests")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
    ): FirmErasureListDto = mapper.toDto(requests.list(mapper.caller(jwt)))

    @PostMapping("/firms/current/erasure-requests")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun request(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: FirmErasureRequestBody,
    ): ResponseEntity<FirmErasureDto> {
        val handover = checkNotNull(DataHandover.of(body.handover))
        val view = requests.request(mapper.caller(jwt), body.clientId, handover)
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.toDto(view))
    }

    @PostMapping("/firms/current/erasure-requests/{id}/confirmation")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun confirm(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): FirmErasureDto = mapper.toDto(requests.confirm(mapper.caller(jwt), mapper.id(id)))

    @PostMapping("/firms/current/erasure-requests/{id}/cancellation")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun cancel(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): FirmErasureDto = mapper.toDto(requests.cancel(mapper.caller(jwt), mapper.id(id)))

    @GetMapping("/admin/firm-erasures")
    @Requires("admin.users.read")
    fun all(
        @RequestParam(defaultValue = "started") status: String,
    ): FirmErasureListDto = mapper.toDto(progress.list(mapper.state(status)))

    /** The request is a firm's, not one person's: decided on the platform, as the firm may be gone. Ids, codes, counts and times only. */
    @GetMapping("/admin/firm-erasures/{id}")
    @Requires("admin.users.read", resource = ResourceTypes.PLATFORM)
    fun one(
        @PathVariable id: String,
    ): FirmErasureDto = mapper.toDto(progress.get(mapper.id(id)))
}
