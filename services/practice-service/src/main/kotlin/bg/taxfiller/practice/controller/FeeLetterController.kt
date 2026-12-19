package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.FeeLetterData
import bg.taxfiller.practice.dto.FeeLetterPage
import bg.taxfiller.practice.mapper.FeeLetterMapper
import bg.taxfiller.practice.service.FeeLetterReadService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * The fee-change letter of a proposal (AF36, flag `firm.proposals`; off: 404): the firm reads the newest one of a
 * proposal, a portal contact the sent ones of the client group. Read-only: the letter is written by the fee change and
 * frozen by the send, never through these routes.
 */
@RestController
@RequestMapping
class FeeLetterController(
    private val records: RecordEndpoints,
    private val letters: FeeLetterReadService,
    private val mapper: FeeLetterMapper,
) {
    @GetMapping("/proposals/{id}/fee-letter")
    @Requires("client.read", resource = "proposal")
    fun get(
        principal: Principal,
        @PathVariable id: UUID,
    ): FeeLetterData = mapper.map(letters.ofProposal(records.mapper.caller(principal), id))

    @GetMapping("/portal/proposals/{id}/fee-letter")
    @Requires("portal.read", resource = "proposal")
    fun portalGet(
        principal: Principal,
        @PathVariable id: UUID,
    ): FeeLetterData = mapper.map(letters.portalOfProposal(records.mapper.caller(principal), id))

    @GetMapping("/portal/clients/{id}/fee-letters")
    @Requires("portal.read", resource = "client")
    fun portalList(
        principal: Principal,
        @PathVariable id: UUID,
    ): FeeLetterPage = FeeLetterPage(letters.portalOfClient(records.mapper.caller(principal), id).map(mapper::map))
}
