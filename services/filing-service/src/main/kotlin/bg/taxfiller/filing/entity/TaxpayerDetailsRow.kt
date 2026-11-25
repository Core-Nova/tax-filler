package bg.taxfiller.filing.entity

import bg.taxfiller.filing.crypto.EncryptedValue
import java.util.UUID

/** A row of `taxpayer_details`: the personal number, IBAN, address and the children (JSON) are still sealed here. */
data class TaxpayerDetailsRow(
    val caseId: UUID,
    val firstName: String?,
    val middleName: String?,
    val lastName: String?,
    val egn: EncryptedValue?,
    val iban: EncryptedValue?,
    val address: EncryptedValue?,
    val phone: String?,
    val email: String?,
    val details: Map<String, String>,
    val updatedBy: UUID,
    val taxResidence: String? = null,
    val children: EncryptedValue? = null,
)
