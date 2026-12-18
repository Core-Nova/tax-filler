package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.CaseResponse
import bg.taxfiller.filing.dto.ChildrenDeclarationResponse
import bg.taxfiller.filing.dto.ComputationResponse
import bg.taxfiller.filing.dto.DetailsFields
import bg.taxfiller.filing.dto.DetailsResponse
import bg.taxfiller.filing.dto.MissingEntryDto
import bg.taxfiller.filing.dto.MissingResponse
import bg.taxfiller.filing.dto.PutDetailsRequest
import bg.taxfiller.filing.model.DeclarationsView
import bg.taxfiller.filing.model.DetailsInput
import bg.taxfiller.filing.model.DetailsView
import bg.taxfiller.filing.model.Masking
import bg.taxfiller.filing.model.MissingResult
import bg.taxfiller.filing.model.StoredComputation
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.TaxpayerDetails
import org.springframework.stereotype.Component

/** Between the request and response shapes of the details, computation and missing endpoints and their models. */
@Component
class DetailsDtoMapper {
    fun toInput(request: PutDetailsRequest) =
        DetailsInput(
            request.firstName,
            request.middleName,
            request.lastName,
            request.egn,
            request.iban,
            request.address,
            request.phone,
            request.email,
            request.details.orEmpty(),
            request.taxResidence,
            request.children?.map(ChildDtos::toModel),
            request.spouse?.let(ReliefDetailDtos::toModel),
            request.repairedHome?.let(ReliefDetailDtos::toModel),
        )

    fun toResponse(view: DetailsView) =
        DetailsResponse(
            case = caseResponse(view.case),
            stored = fields(view.details, masked = !view.revealEgn),
            suggested = view.suggested?.let { fields(it, masked = !view.ownerInPerson, maskIban = !view.ownerInPerson) },
        )

    fun toResponse(computation: StoredComputation) =
        ComputationResponse(
            computation.caseVersion,
            computation.rulePackVersion,
            computation.rulePackChecksum,
            computation.computedAt,
            computation.result,
            computation.pinnedPackVersion,
            computation.packNotice,
        )

    fun toResponse(result: MissingResult) =
        MissingResponse(
            caseResponse(result.case),
            result.currency,
            result.missing.map { MissingEntryDto(it.kind, it.key, it.reason, it.refs) },
        )

    private fun fields(
        details: TaxpayerDetails,
        masked: Boolean,
        maskIban: Boolean = false,
    ) = DetailsFields(
        firstName = details.firstName,
        middleName = details.middleName,
        lastName = details.lastName,
        egn = details.egn?.let { if (masked) Masking.egn(it) else it },
        iban = details.iban?.let { if (maskIban) Masking.egn(it) else it },
        address = details.address,
        phone = details.phone,
        email = details.email,
        details = details.details,
        taxResidence = details.taxResidence,
        children = details.children.map { ChildDtos.toDto(it, masked) },
        spouse = details.spouse?.let { ReliefDetailDtos.toDto(it, masked) },
        repairedHome = details.repairedHome?.let(ReliefDetailDtos::toDto),
    )

    /** What submission-service prints on forms 2005 and 2006; numbers masked unless the view is [DeclarationsView.whole]. */
    fun toResponse(view: DeclarationsView): ChildrenDeclarationResponse {
        val d = view.details
        return ChildrenDeclarationResponse(
            caseVersion = view.case.version,
            whole = view.whole,
            declarant = ChildDtos.declared(DeclaredName(d.firstName, d.middleName, d.lastName), d.egn, !view.whole, view.schemes),
            taxResidence = d.taxResidence,
            children = d.children.map { ChildDtos.declared(it, !view.whole, view.schemes) },
        )
    }

    private fun caseResponse(case: TaxCase) = CaseResponse.of(case)
}
