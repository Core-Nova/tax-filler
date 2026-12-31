package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.FirmLegalDetailsBody
import bg.taxfiller.practice.dto.FirmLegalDetailsUpdateRequest
import bg.taxfiller.practice.model.FirmLegalDetails

/** The firm's legal details (V45) to and from their contract shapes; a blank value is no value. */
object LegalDetailsMapper {
    fun body(details: FirmLegalDetails): FirmLegalDetailsBody =
        FirmLegalDetailsBody(
            name = details.name,
            seat = details.seat,
            address = details.address,
            phone = details.phone,
            email = details.email,
            registerEntry = details.registerEntry,
            vatRegistered = details.vatRegistered,
            vatNumber = details.vatNumber,
            complete = details.complete,
            missing = details.missing(),
            version = details.version,
            updatedAt = details.updatedAt,
        )

    fun change(request: FirmLegalDetailsUpdateRequest): FirmLegalDetails =
        FirmLegalDetails(
            name = text(request.name),
            seat = text(request.seat),
            address = text(request.address),
            phone = text(request.phone),
            email = text(request.email),
            registerEntry = text(request.registerEntry),
            vatRegistered = request.vatRegistered,
            vatNumber = text(request.vatNumber),
        )

    private fun text(value: String?): String? = value?.trim()?.ifEmpty { null }
}
