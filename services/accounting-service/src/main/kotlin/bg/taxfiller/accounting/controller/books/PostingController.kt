package bg.taxfiller.accounting.controller.books

import bg.taxfiller.accounting.dto.books.BookProposalResult
import bg.taxfiller.accounting.dto.books.PostingRuleChange
import bg.taxfiller.accounting.dto.books.PostingRuleData
import bg.taxfiller.accounting.dto.books.PostingRuleList
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.books.BookDtoMapper
import bg.taxfiller.accounting.model.books.ProposalRequest
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.books.PostingRuleService
import bg.taxfiller.accounting.service.books.ProposalService
import bg.taxfiller.accounting.service.books.RuleChange
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import com.fasterxml.jackson.databind.JsonNode
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Posting rules and the drafts they make (`/v1/books/posting-rules`, `/v1/books/proposals`). Nothing here posts an entry. */
@RestController
@RequestMapping("/books")
class PostingController(
    private val rules: PostingRuleService,
    private val proposals: ProposalService,
    private val requests: RequestMapper,
    private val mapper: BookDtoMapper,
) {
    @GetMapping("/posting-rules")
    @Requires("accounting.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun rules(
        principal: Principal,
        @RequestParam entityId: UUID,
    ): PostingRuleList = mapper.rules(rules.list(requests.caller(principal), entityId))

    @PutMapping("/posting-rules/{rule}")
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun change(
        principal: Principal,
        @PathVariable rule: String,
        @Valid @RequestBody body: PostingRuleChange,
    ): PostingRuleData {
        val change = RuleChange(body.version!!, body.enabled, body.accounts)
        return mapper.rule(rules.change(requests.caller(principal), body.entityId!!, rule, change))
    }

    /** Drafts from records of the service; proposals from payroll also ask for `accounting.payroll.read` on the client. */
    @PostMapping("/proposals")
    @Requires("accounting.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun propose(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody body: JsonNode,
    ): BookProposalResult {
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        return mapper.proposals(proposals.propose(requests.caller(principal), request, mapper.read(ProposalRequest::class.java, body)))
    }
}
