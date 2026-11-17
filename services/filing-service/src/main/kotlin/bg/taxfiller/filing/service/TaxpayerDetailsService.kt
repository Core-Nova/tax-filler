package bg.taxfiller.filing.service

import bg.taxfiller.filing.CaseRepository
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.DetailsInput
import bg.taxfiller.filing.model.DetailsView
import bg.taxfiller.filing.model.Masking
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ForbiddenException
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/** "Your details": reads and saves the taxpayer's names, identifiers, contact data and computation inputs. */
@Service
class TaxpayerDetailsService(
    private val access: CaseAccessService,
    private val cases: CaseRepository,
    private val repository: TaxpayerDetailsRepository,
    private val mapper: TaxpayerDetailsMapper,
    private val validator: DetailsValidator,
    private val suggestions: DetailSuggestionService,
    private val events: CaseEventRecorder,
) {
    /**
     * The stored details, or suggestions from documents while nothing is stored. The personal number is
     * whole only for the owner in person who asks for it (`reveal`); a delegate asking gets 403.
     */
    fun get(
        id: UUID,
        principal: Principal,
        revealEgn: Boolean,
    ): DetailsView {
        val case = access.authorize(id, principal, Scopes.CASE_READ)
        events.delegateRead(case, principal, DataCategory.DETAILS)
        if (revealEgn && !principal.isOwnerInPerson(case.taxpayerId.toString())) throw ForbiddenException("reveal_owner_only")
        val stored = stored(case.id)
        val suggested = if (stored.isEmpty) suggestions.forCase(case.id) else null
        return DetailsView(case, stored, suggested, revealEgn, principal.isOwnerInPerson(case.taxpayerId.toString()))
    }

    /**
     * Replaces the details. The details are case data: the case version moves up (409 `case_changed` when
     * [expectedVersion] is stale), so a stored computation of the old version is never shown again.
     */
    @Transactional
    fun save(
        id: UUID,
        input: DetailsInput,
        expectedVersion: Int?,
        principal: Principal,
    ): DetailsView {
        val case = access.authorize(id, principal, Scopes.CASE_WRITE)
        val validated = validator.validate(keepStoredNumber(input, stored(case.id).egn))
        val version =
            cases.bumpVersion(case.id, expectedVersion, UUID.fromString(principal.auditActor))
                ?: throw ConflictException("case_changed", "Someone else changed this return")
        repository.save(mapper.toRow(case.id, validated, UUID.fromString(principal.auditActor)))
        return DetailsView(case.copy(version = version), validated, null, false, principal.isOwnerInPerson(case.taxpayerId.toString()))
    }

    private fun stored(caseId: UUID): TaxpayerDetails = repository.find(caseId)?.let(mapper::toModel) ?: TaxpayerDetails()

    /** A client that shows the masked number and sends it back unchanged means "keep the stored one". */
    private fun keepStoredNumber(
        input: DetailsInput,
        storedEgn: String?,
    ): DetailsInput =
        if (storedEgn != null && input.egn != null && Masking.isMaskOf(input.egn, storedEgn)) input.copy(egn = storedEgn) else input
}
