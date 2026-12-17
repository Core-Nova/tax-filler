package bg.taxfiller.filing.entity

import bg.taxfiller.filing.crypto.EncryptedValue
import java.util.UUID

/**
 * A row of `taxpayer_details`. [document] is the sealed details document (CY10, `details_enc`, the version of its schema
 * in [documentSchema]); reads come from it. The personal number, IBAN, address, the children (JSON), the spouse and the
 * repaired home (JSON each) are also still sealed in their own columns for one release (expand then contract: a pod of
 * the previous release reads them); a row without a document (written by that release) is read from them.
 */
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
    val spouse: EncryptedValue? = null,
    val repairedHome: EncryptedValue? = null,
    val document: EncryptedValue? = null,
    val documentSchema: Int? = null,
)
