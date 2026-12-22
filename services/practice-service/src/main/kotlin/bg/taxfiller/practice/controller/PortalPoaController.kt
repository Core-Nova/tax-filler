package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.PortalPoaBody
import bg.taxfiller.practice.dto.PortalPoaPage
import bg.taxfiller.practice.dto.SignPoaRequest
import bg.taxfiller.practice.mapper.PublicPageMapper
import bg.taxfiller.practice.model.PoaSignCommand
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
 * The client's side of a power of attorney (AF59, flag `portal.journey`; off: 404): the list for one client group and
 * the acceptance with a simple e-signature by a portal contact with `sign`.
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
    ): PortalPoaPage = PortalPoaPage(poas.list(records.mapper.caller(principal), client).map(PublicPageMapper::poa))

    @PostMapping("/portal/poas/{id}/sign")
    @Requires("portal.sign", resource = "poa")
    fun sign(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: SignPoaRequest,
    ): PortalPoaBody {
        val command = PoaSignCommand(body.signerName, body.consent, body.contentHash, body.ipHash)
        return PublicPageMapper.poa(poas.sign(records.mapper.caller(principal), id, command))
    }
}
