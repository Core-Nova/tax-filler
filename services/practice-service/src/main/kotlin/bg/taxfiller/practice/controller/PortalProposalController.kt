package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.AcceptProposalRequest
import bg.taxfiller.practice.dto.DeclineProposalRequest
import bg.taxfiller.practice.dto.FeeChangeRequest
import bg.taxfiller.practice.dto.PortalProposalData
import bg.taxfiller.practice.dto.PortalProposalPage
import bg.taxfiller.practice.dto.ProposalData
import bg.taxfiller.practice.mapper.PortalProposalMapper
import bg.taxfiller.practice.model.AcceptCommand
import bg.taxfiller.practice.model.ConsumerAcceptance
import bg.taxfiller.practice.service.ProposalAcceptanceService
import bg.taxfiller.practice.service.ProposalFeeChangeService
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.math.BigDecimal
import java.util.UUID

/**
 * The client's side of a proposal (AF32, flag `firm.proposals`): read (the first read marks it viewed), accept online
 * and decline with a reason, for a portal contact of the proposal's client group; plus the firm's percent fee change on
 * a draft. Off, all of it is 404.
 */
@RestController
@RequestMapping
class PortalProposalController(
    private val records: RecordEndpoints,
    private val acceptance: ProposalAcceptanceService,
    private val feeChange: ProposalFeeChangeService,
    private val mapper: PortalProposalMapper,
) {
    @GetMapping("/portal/clients/{id}/proposals")
    @Requires("portal.read", resource = "client")
    fun list(
        principal: Principal,
        @PathVariable id: UUID,
    ): PortalProposalPage = PortalProposalPage(acceptance.listFor(records.mapper.caller(principal), id).map(mapper::map))

    @GetMapping("/portal/proposals/{id}")
    @Requires("portal.read", resource = "proposal")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): PortalProposalData = mapper.map(acceptance.view(records.mapper.caller(principal), id))

    @PostMapping("/portal/proposals/{id}/accept")
    @Requires("portal.sign", resource = "proposal")
    fun accept(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: AcceptProposalRequest,
    ): PortalProposalData {
        val consumer =
            ConsumerAcceptance(
                body.consumerInformationHash,
                body.expressRequest?.textVersion,
                body.withdrawalAcknowledgement?.textVersion,
            )
        val command = AcceptCommand(body.signerName, body.consent, body.contentHash, body.ipHash, consumer)
        return mapper.map(acceptance.accept(records.mapper.caller(principal), id, command))
    }

    @PostMapping("/portal/proposals/{id}/decline")
    @Requires("portal.sign", resource = "proposal")
    fun decline(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: DeclineProposalRequest,
    ): PortalProposalData = mapper.map(acceptance.decline(records.mapper.caller(principal), id, body.reason))

    @PostMapping("/proposals/{id}/fee-change")
    @Requires("proposal.write", resource = "proposal")
    fun feeChange(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: FeeChangeRequest,
    ): ResponseEntity<RecordEnvelope<ProposalData>> {
        val view = feeChange.apply(records.mapper.caller(principal), id, ifMatch, BigDecimal(body.percent!!))
        return records.ok(view, ProposalData::class.java)
    }
}
