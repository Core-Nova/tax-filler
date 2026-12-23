package bg.taxfiller.audit.controller

import bg.taxfiller.audit.dto.AccessPageDto
import bg.taxfiller.audit.dto.ChainReportDto
import bg.taxfiller.audit.mapper.AuditDtoMapper
import bg.taxfiller.audit.service.AccessHistoryService
import bg.taxfiller.audit.service.ChainVerificationService
import bg.taxfiller.audit.service.FirmFilterRequest
import bg.taxfiller.audit.service.PageRequest
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.NotFoundException
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/** The audit trail over HTTP (contracts/openapi/audit.yaml). `limit` and `cursor` are strings so the service names the mistake. */
@RestController
class AuditController(
    private val access: AccessHistoryService,
    private val chains: ChainVerificationService,
    private val mapper: AuditDtoMapper,
) {
    @GetMapping("/audit/me")
    @Requires("audit.read.own", resource = ResourceTypes.SELF)
    fun me(
        principal: Principal,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(required = false) limit: String?,
    ): AccessPageDto = mapper.toDto(access.forSubject(principal.subject, cursor, limit))

    @GetMapping("/audit/firm")
    @Requires("audit.read.firm", resource = ResourceTypes.ACTIVE_FIRM)
    fun firm(
        principal: Principal,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(required = false) limit: String?,
        @RequestParam(required = false) clientId: String?,
        filters: FirmFilterRequest,
    ): AccessPageDto =
        mapper.toDto(
            access.forFirm(FirmClaims.firmClaim(principal) ?: throw NotFoundException(), PageRequest(cursor, limit), clientId, filters),
        )

    /** X18: what staff did, for the admin Audit screen. */
    @GetMapping("/audit/admin")
    @Requires("audit.read.all")
    fun admin(
        @RequestParam(required = false) cursor: String?,
        @RequestParam(required = false) limit: String?,
        @RequestParam(required = false) staffId: String?,
        @RequestParam(required = false) permission: String?,
    ): AccessPageDto = mapper.toDto(access.forStaff(PageRequest(cursor, limit), staffId, permission))

    @GetMapping("/audit/chain/{day}")
    @Requires("audit.read.all")
    fun chain(
        @PathVariable day: String,
    ): ChainReportDto = mapper.toDto(chains.verify(day))
}
