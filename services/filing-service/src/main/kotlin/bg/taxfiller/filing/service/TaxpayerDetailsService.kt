package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.DeclarationsView
import bg.taxfiller.filing.model.DetailsInput
import bg.taxfiller.filing.model.DetailsView
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.Masking
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ConflictException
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
        val case = access.authorize(id, principal, Permission.CASE_READ)
        events.delegateRead(case, principal, DataCategory.DETAILS)
        if (revealEgn) access.require(case, principal, Permission.CASE_PERSONAL_REVEAL)
        val stored = stored(case.id)
        val suggested = if (stored.isEmpty) suggestions.forCase(case.id) else null
        return DetailsView(case, stored, suggested, revealEgn, whole(case, principal))
    }

    /**
     * Replaces the details. The details are case data: the case version moves up (409 `case_changed` when
     * [expectedVersion] is stale), so a stored computation of the old version is never shown again. A child's disability
     * marks need the taxpayer's `health_data` consent (403 `health_consent_required`, V13).
     */
    @Transactional
    fun save(
        id: UUID,
        input: DetailsInput,
        expectedVersion: Int?,
        principal: Principal,
    ): DetailsView {
        val case = access.authorize(id, principal, Permission.CASE_WRITE)
        val before = stored(case.id)
        val validated = validator.validateFor(case, keepStoredNumbers(input, before))
        val actor = UUID.fromString(principal.auditActor)
        val version =
            cases.bumpVersion(case.id, expectedVersion, actor)
                ?: throw ConflictException("case_changed", "Someone else changed this return")
        repository.save(mapper.toRow(case.id, validated, actor))
        cases.recordHistory(
            HistoryChange(case.id, HistoryKind.DETAILS_CHANGED, DETAILS, actor, version, before.takeUnless { it.isEmpty }, validated),
        )
        return DetailsView(case.copy(version = version), validated, null, false, whole(case, principal))
    }

    /**
     * What forms 2005 and 2006 need (the declarant and the children) at the case's current version, for
     * submission-service to print them. The personal numbers are whole for the owner in person only; a delegate with
     * `case:read` gets them masked, and the read is recorded like any delegate read of the details.
     */
    fun declarations(
        id: UUID,
        principal: Principal,
    ): DeclarationsView {
        val case = access.authorize(id, principal, Permission.CASE_READ)
        events.delegateRead(case, principal, DataCategory.DETAILS)
        val details = stored(case.id)
        return DeclarationsView(case, details, whole(case, principal), validator.schemes(case.jurisdiction, details))
    }

    /** Whether the caller may see personal numbers whole (`case.personal.reveal`: the owner in person); else masked. */
    private fun whole(
        case: TaxCase,
        principal: Principal,
    ): Boolean = access.allows(case, principal, Permission.CASE_PERSONAL_REVEAL)

    private fun stored(caseId: UUID): TaxpayerDetails = repository.find(caseId)?.let(mapper::toModel) ?: TaxpayerDetails()

    /**
     * A client that shows the masked numbers and sends them back unchanged means "keep the stored ones": the person's
     * own, each child's and other parent's (matched by the child's place in the list), and the spouse's.
     */
    private fun keepStoredNumbers(
        input: DetailsInput,
        stored: TaxpayerDetails,
    ): DetailsInput {
        val children = input.children?.mapIndexed { i, child -> keepChildNumbers(child, stored.children.getOrNull(i)) }
        val spouse = input.spouse?.let { it.copy(personalId = kept(it.personalId, stored.spouse?.personalId)) }
        return input.copy(egn = kept(input.egn, stored.egn), children = children, spouse = spouse)
    }

    private fun keepChildNumbers(
        child: ChildDetails,
        stored: ChildDetails?,
    ): ChildDetails {
        if (stored == null) return child
        val parent = child.otherParent?.let { it.copy(personalId = kept(it.personalId, stored.otherParent?.personalId)) }
        return child.copy(personalId = kept(child.personalId, stored.personalId), otherParent = parent)
    }

    private fun kept(
        sent: String?,
        stored: String?,
    ): String? = if (stored != null && sent != null && Masking.isMaskOf(sent, stored)) stored else sent

    private companion object {
        /** Subject of a details entry in the case history. */
        const val DETAILS = "details"
    }
}
