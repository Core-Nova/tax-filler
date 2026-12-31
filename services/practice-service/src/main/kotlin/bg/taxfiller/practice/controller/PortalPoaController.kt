package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.ApprovePoaRequest
import bg.taxfiller.practice.dto.PoaCopyBody
import bg.taxfiller.practice.dto.PoaTextViewBody
import bg.taxfiller.practice.dto.PortalPoaBody
import bg.taxfiller.practice.dto.PortalPoaPage
import bg.taxfiller.practice.mapper.PoaMapper
import bg.taxfiller.practice.service.PortalPoaService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The full text of a power of attorney (AF59, V45; flag `portal.journey`; off: 404): the client reads, approves (not a
 * signature), keeps a copy and withdraws; a member of the firm reads the same text and its approval.
 */
@RestController
class PortalPoaController(
    private val poas: PortalPoaService,
    private val records: RecordEndpoints,
) {
    @GetMapping("/portal/poas")
    @DecidedInService("portal.read", reason = "the client group is named in the query (client), decided in PortalPoaService")
    fun list(
        principal: Principal,
        @RequestParam("client") client: UUID,
    ): PortalPoaPage = PortalPoaPage(poas.list(records.mapper.caller(principal), client).map(PoaMapper::portal))

    @PostMapping("/portal/poas/{id}/approve")
    @Requires("portal.sign", resource = "poa")
    fun approve(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: ApprovePoaRequest,
    ): PortalPoaBody = PoaMapper.portal(poas.approve(records.mapper.caller(principal), id, PoaMapper.command(body)))

    @GetMapping("/portal/poas/{id}/copy")
    @Requires("portal.read", resource = "poa")
    fun copy(
        principal: Principal,
        @PathVariable id: UUID,
    ): PoaCopyBody = PoaMapper.copy(poas.copy(records.mapper.caller(principal), id))

    @PostMapping("/portal/poas/{id}/withdraw")
    @Requires("portal.sign", resource = "poa")
    fun withdraw(
        principal: Principal,
        @PathVariable id: UUID,
    ): PortalPoaBody = PoaMapper.portal(poas.withdraw(records.mapper.caller(principal), id))

    @GetMapping("/poas/{id}/text")
    @Requires("client.read", resource = "poa")
    fun text(
        principal: Principal,
        @PathVariable id: UUID,
    ): PoaTextViewBody = PoaMapper.view(poas.textFor(records.mapper.caller(principal), id))
}
