package bg.taxfiller.practice.controller

import bg.taxfiller.practice.dto.ConsumerBlockBody
import bg.taxfiller.practice.dto.ConsumerContractCopyBody
import bg.taxfiller.practice.dto.SettleWithdrawalRequest
import bg.taxfiller.practice.dto.WithdrawContractRequest
import bg.taxfiller.practice.mapper.ConsumerMapper
import bg.taxfiller.practice.model.ConsumerWithdrawCommand
import bg.taxfiller.practice.service.ConsumerContractService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * A private person's contract made from a proposal (V44): the person keeps the confirmation and withdraws; the firm reads the
 * contract and says how much was done before a withdrawal.
 */
@RestController
class ConsumerContractController(
    private val contracts: ConsumerContractService,
    private val records: RecordEndpoints,
) {
    @GetMapping("/portal/proposals/{id}/contract")
    @Requires("portal.read", resource = "proposal")
    fun copy(
        principal: Principal,
        @PathVariable id: UUID,
    ): ConsumerContractCopyBody = ConsumerMapper.copy(contracts.copy(records.mapper.caller(principal), id))

    @PostMapping("/portal/proposals/{id}/withdrawal")
    @Requires("portal.sign", resource = "proposal")
    fun withdraw(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: WithdrawContractRequest,
    ): ConsumerBlockBody {
        val command = ConsumerWithdrawCommand(body.statementVersion, body.consumerName)
        return ConsumerMapper.block(contracts.withdraw(records.mapper.caller(principal), id, command))
    }

    @GetMapping("/proposals/{id}/consumer-contract")
    @Requires("client.read", resource = "proposal")
    fun forFirm(
        principal: Principal,
        @PathVariable id: UUID,
    ): ConsumerBlockBody = ConsumerMapper.block(contracts.forFirm(records.mapper.caller(principal), id), forFirm = true)

    @PostMapping("/proposals/{id}/consumer-contract/settlement")
    @Requires("proposal.write", resource = "proposal")
    fun settle(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: SettleWithdrawalRequest,
    ): ConsumerBlockBody =
        ConsumerMapper.block(contracts.settle(records.mapper.caller(principal), id, ConsumerMapper.performed(body)), forFirm = true)
}
