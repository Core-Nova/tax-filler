package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.entity.TaxpayerDetailsRow
import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.HomeAddress
import bg.taxfiller.filing.model.SpouseDetails
import bg.taxfiller.filing.model.TaxpayerDetails
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Seals and opens the personal columns between a stored row and the details model. The children of forms 2005 and
 * 2006 are sealed as one JSON array: their names, personal numbers and birth dates are never stored in clear. The spouse
 * (Appendix 10 Part V) and the repaired home's address (Part VIII) are sealed as one JSON object each.
 */
@Component
class TaxpayerDetailsMapper(
    private val cipher: FieldCipher,
    private val json: ObjectMapper,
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
            taxResidence = row.taxResidence,
            children = row.children?.let { json.readValue(cipher.decrypt(it, row.caseId, CHILDREN), CHILD_LIST) }.orEmpty(),
            spouse = row.spouse?.let { json.readValue(cipher.decrypt(it, row.caseId, SPOUSE), SpouseDetails::class.java) },
            repairedHome = row.repairedHome?.let { json.readValue(cipher.decrypt(it, row.caseId, REPAIRED_HOME), HomeAddress::class.java) },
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
            taxResidence = details.taxResidence,
            children = details.children.takeIf { it.isNotEmpty() }?.let { cipher.encrypt(json.writeValueAsString(it), caseId, CHILDREN) },
            spouse = details.spouse?.let { cipher.encrypt(json.writeValueAsString(it), caseId, SPOUSE) },
            repairedHome = details.repairedHome?.let { cipher.encrypt(json.writeValueAsString(it), caseId, REPAIRED_HOME) },
        )

    /** The column names are part of the associated data: renaming one makes its stored values unreadable. */
    private companion object {
        const val EGN = "egn_enc"
        const val IBAN = "iban_enc"
        const val ADDRESS = "address_enc"
        const val CHILDREN = "children_enc"
        const val SPOUSE = "spouse_enc"
        const val REPAIRED_HOME = "repaired_home_enc"
        val CHILD_LIST = object : TypeReference<List<ChildDetails>>() {}
    }
}
