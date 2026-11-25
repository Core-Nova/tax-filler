package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.ChildDto
import bg.taxfiller.filing.dto.DeclaredChildDto
import bg.taxfiller.filing.dto.DeclaredPersonDto
import bg.taxfiller.filing.dto.DisabilityDecisionDto
import bg.taxfiller.filing.dto.OtherParentDto
import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.DisabilityDecision
import bg.taxfiller.filing.model.Masking
import bg.taxfiller.filing.model.OtherParent
import bg.taxfiller.validation.Egn
import bg.taxfiller.validation.Lnch

/** Pure conversion of the children of forms 2005 and 2006 between their request, response and model shapes. */
internal object ChildDtos {
    fun toModel(dto: ChildDto) =
        ChildDetails(
            firstName = dto.firstName,
            middleName = dto.middleName,
            lastName = dto.lastName,
            personalId = dto.personalId,
            birthDate = dto.birthDate,
            residence = dto.residence,
            role = dto.role,
            notInStateCare = dto.notInStateCare,
            disabled = dto.disabled ?: false,
            disabilityDecision = dto.disabilityDecision?.let { DisabilityDecision(it.number, it.date, it.validUntil) },
            otherParent = dto.otherParent?.let { OtherParent(it.firstName, it.middleName, it.lastName, it.personalId) },
        )

    /** The child as "Your details" shows it; personal numbers masked like the person's own when [masked]. */
    fun toDto(
        child: ChildDetails,
        masked: Boolean,
    ) = ChildDto(
        firstName = child.firstName,
        middleName = child.middleName,
        lastName = child.lastName,
        personalId = child.personalId?.let { mask(it, masked) },
        birthDate = child.birthDate,
        residence = child.residence,
        role = child.role,
        notInStateCare = child.notInStateCare,
        disabled = child.disabled,
        disabilityDecision = child.disabilityDecision?.let { DisabilityDecisionDto(it.number, it.date, it.validUntil) },
        otherParent =
            child.otherParent?.let {
                OtherParentDto(it.firstName, it.middleName, it.lastName, it.personalId?.let { id -> mask(id, masked) })
            },
    )

    fun declared(
        child: ChildDetails,
        masked: Boolean,
    ) = DeclaredChildDto(
        person = declared(child.firstName, child.middleName, child.lastName, child.personalId, masked),
        birthDate = child.birthDate,
        residence = child.residence,
        role = child.role,
        notInStateCare = child.notInStateCare,
        disabled = child.disabled,
        disabilityDecision = child.disabilityDecision?.let { DisabilityDecisionDto(it.number, it.date, it.validUntil) },
        otherParent = child.otherParent?.let { declared(it.firstName, it.middleName, it.lastName, it.personalId, masked) },
    )

    fun declared(
        firstName: String?,
        middleName: String?,
        lastName: String?,
        personalId: String?,
        masked: Boolean,
    ) = DeclaredPersonDto(firstName, middleName, lastName, personalId?.let { mask(it, masked) }, personalId?.let(::kindOf))

    /** `EGN` (form code 1) or `LNCH` (code 3), told by checksum from the whole number; null when it is neither. */
    private fun kindOf(personalId: String): String? =
        when {
            Egn.isValid(personalId) -> "EGN"
            Lnch.isValid(personalId) -> "LNCH"
            else -> null
        }

    private fun mask(
        id: String,
        masked: Boolean,
    ) = if (masked) Masking.egn(id) else id
}
