package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.StatementImportList
import bg.taxfiller.billing.dto.StatementImportParams
import bg.taxfiller.billing.dto.StatementMatchConfirm
import bg.taxfiller.billing.dto.StatementMatchData
import bg.taxfiller.billing.dto.StatementMatchList
import bg.taxfiller.billing.dto.StatementMatchParams
import bg.taxfiller.billing.dto.StatementMatchingSettingsData
import bg.taxfiller.billing.mapper.RecordDtoMapper
import bg.taxfiller.billing.mapper.StatementMatchDtoMapper
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.service.StatementImportService
import bg.taxfiller.billing.service.StatementMatchService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Matching the firm's own bank statement lines to its invoices (AF41c, flag `billing.statement_matching`): the client
 * group that holds the firm's statements, the imported statements, proposals, and confirming or rejecting them.
 */
@RestController
class StatementMatchController(
    private val imports: StatementImportService,
    private val matches: StatementMatchService,
    private val records: RecordDtoMapper,
    private val mapper: StatementMatchDtoMapper,
) {
    @GetMapping("/statement-matching/settings")
    @Requires("invoice.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun settings(principal: Principal): StatementMatchingSettingsData =
        StatementMatchingSettingsData(imports.ownClientId(records.caller(principal)))

    @PutMapping("/statement-matching/settings")
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun changeSettings(
        principal: Principal,
        @RequestBody body: StatementMatchingSettingsData,
    ): StatementMatchingSettingsData {
        val ownClientId = imports.changeOwnClientId(records.caller(principal), body.ownClientId)
        return StatementMatchingSettingsData(ownClientId)
    }

    @GetMapping("/statement-imports")
    @Requires("invoice.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun listImports(
        principal: Principal,
        @Valid params: StatementImportParams,
    ): StatementImportList = mapper.imports(imports.list(records.caller(principal), params.status))

    @PostMapping("/statement-imports/{documentId}/proposals")
    @Requires("invoice.issue", resource = ResourceTypes.ACTIVE_FIRM)
    fun propose(
        principal: Principal,
        @PathVariable documentId: UUID,
    ): StatementMatchList = mapper.matches(matches.propose(records.caller(principal), documentId))

    @GetMapping("/statement-matches")
    @Requires("invoice.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun listMatches(
        principal: Principal,
        @Valid params: StatementMatchParams,
    ): StatementMatchList {
        val document = params.document ?: throw ValidationFailedException(DOCUMENT, REQUIRED)
        return mapper.matches(matches.list(records.caller(principal), document, params.status))
    }

    @PostMapping("/statement-matches/{id}/confirm")
    @Requires("invoice.issue", resource = ResourceTypes.ACTIVE_FIRM)
    fun confirm(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestBody(required = false) body: StatementMatchConfirm?,
    ): StatementMatchData = mapper.match(matches.confirm(records.caller(principal), id, body?.invoiceId))

    @PostMapping("/statement-matches/{id}/reject")
    @Requires("invoice.issue", resource = ResourceTypes.ACTIVE_FIRM)
    fun reject(
        principal: Principal,
        @PathVariable id: UUID,
    ): StatementMatchData = mapper.match(matches.reject(records.caller(principal), id))

    private companion object {
        const val DOCUMENT = "document"
        const val REQUIRED = "required"
    }
}
