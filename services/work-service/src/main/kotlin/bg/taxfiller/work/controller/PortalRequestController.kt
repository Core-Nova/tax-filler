package bg.taxfiller.work.controller

import bg.taxfiller.records.IfMatch
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.work.dto.DontHaveInput
import bg.taxfiller.work.dto.LaterInput
import bg.taxfiller.work.dto.PortalRequest
import bg.taxfiller.work.dto.PortalRequestList
import bg.taxfiller.work.model.LineMoves
import bg.taxfiller.work.service.LineCommand
import bg.taxfiller.work.service.LineInput
import bg.taxfiller.work.service.PortalRequestService
import bg.taxfiller.work.service.RequestLineService
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The document requests a client's portal contact answers (`/v1/portal/requests`, AF09), and (AF58) the client's own
 * moves of a line: she does not have it, it comes later, or she takes either back (`portal.upload` on the request's
 * client group; the service also checks the entity and the flag).
 */
@RestController
@RequestMapping("/portal/requests")
class PortalRequestController(
    private val records: RecordEndpoints,
    private val portal: PortalRequestService,
    private val lines: RequestLineService,
) {
    @GetMapping
    @DecidedInService(
        "portal.upload",
        reason = "a list: each client group the contact holds the upload right on is read from portal access",
    )
    fun list(principal: Principal): PortalRequestList = portal.list(records.mapper.caller(principal))

    @PostMapping("/{id}/items/{itemId}/dont-have")
    @Requires("portal.upload", resource = "request")
    fun dontHave(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody(required = false) body: DontHaveInput?,
    ): ResponseEntity<PortalRequest> =
        answer(principal, LineCommand(id, itemId, LineMoves.DONT_HAVE, LineInput(note = body?.note), ifMatch))

    @PostMapping("/{id}/items/{itemId}/later")
    @Requires("portal.upload", resource = "request")
    fun later(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: LaterInput,
    ): ResponseEntity<PortalRequest> = answer(principal, LineCommand(id, itemId, LineMoves.LATER, LineInput(until = body.until), ifMatch))

    @PostMapping("/{id}/items/{itemId}/reopen")
    @Requires("portal.upload", resource = "request")
    fun reopen(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable itemId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<PortalRequest> = answer(principal, LineCommand(id, itemId, LineMoves.REOPEN, LineInput(), ifMatch))

    private fun answer(
        principal: Principal,
        command: LineCommand,
    ): ResponseEntity<PortalRequest> {
        val request = lines.clientMove(records.mapper.caller(principal), command)
        return ResponseEntity.ok().eTag(IfMatch.etag(request.version!!)).body(request)
    }
}
