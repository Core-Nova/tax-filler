package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.HomeAddressDto
import bg.taxfiller.filing.dto.SpouseDto
import bg.taxfiller.filing.model.HomeAddress
import bg.taxfiller.filing.model.Masking
import bg.taxfiller.filing.model.SpouseDetails

/**
 * Pure conversion of the personal data of Appendix 10 (the spouse of Part V, the repaired home of Part VIII) between their
 * request, response and model shapes.
 */
internal object ReliefDetailDtos {
    fun toModel(dto: SpouseDto) = SpouseDetails(dto.firstName, dto.middleName, dto.lastName, dto.personalId, dto.loanSignedBy)

    fun toModel(dto: HomeAddressDto) = HomeAddress(dto.region, dto.municipality, dto.settlement, dto.postcode, dto.street)

    /** The spouse as shown; the personal number masked like the person's own when [masked]. */
    fun toDto(
        spouse: SpouseDetails,
        masked: Boolean,
    ) = SpouseDto(
        firstName = spouse.firstName,
        middleName = spouse.middleName,
        lastName = spouse.lastName,
        personalId = spouse.personalId?.let { if (masked) Masking.egn(it) else it },
        loanSignedBy = spouse.loanSignedBy,
    )

    fun toDto(home: HomeAddress) = HomeAddressDto(home.region, home.municipality, home.settlement, home.postcode, home.street)
}
