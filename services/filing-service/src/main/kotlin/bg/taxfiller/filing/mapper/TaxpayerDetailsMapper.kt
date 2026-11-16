package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.entity.TaxpayerDetailsRow
import bg.taxfiller.filing.model.TaxpayerDetails
import org.springframework.stereotype.Component
import java.util.UUID

/** Seals and opens the personal columns between a stored row and the details model. */
@Component
class TaxpayerDetailsMapper(
    private val cipher: FieldCipher,
) {
    fun toModel(row: TaxpayerDetailsRow): TaxpayerDetails =
        TaxpayerDetails(
            firstName = row.firstName,
            middleName = row.middleName,
            lastName = row.lastName,
            egn = row.egn?.let { cipher.decrypt(it, row.caseId, EGN) },
            iban = row.iban?.let { cipher.decrypt(it, row.caseId, IBAN) },
            address = row.address?.let { cipher.decrypt(it, row.caseId, ADDRESS) },
            phone = row.phone,
            email = row.email,
            details = row.details,
        )

    fun toRow(
        caseId: UUID,
        details: TaxpayerDetails,
        updatedBy: UUID,
    ): TaxpayerDetailsRow =
        TaxpayerDetailsRow(
            caseId = caseId,
            firstName = details.firstName,
            middleName = details.middleName,
            lastName = details.lastName,
            egn = details.egn?.let { cipher.encrypt(it, caseId, EGN) },
            iban = details.iban?.let { cipher.encrypt(it, caseId, IBAN) },
            address = details.address?.let { cipher.encrypt(it, caseId, ADDRESS) },
            phone = details.phone,
            email = details.email,
            details = details.details,
            updatedBy = updatedBy,
        )

    /** The column names are part of the associated data: renaming one makes its stored values unreadable. */
    private companion object {
        const val EGN = "egn_enc"
        const val IBAN = "iban_enc"
        const val ADDRESS = "address_enc"
    }
}
