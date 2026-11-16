package bg.taxfiller.filing.crypto

import java.util.UUID

/** A stored encrypted value: the id of the key that sealed it and base64(iv | ciphertext | tag). */
data class EncryptedValue(
    val keyId: String,
    val payload: String,
)

/** The value could not be sealed or opened. The message never contains the value. */
class FieldCipherException(
    message: String,
) : RuntimeException(message)

/** Encrypts the personal fields of a case (personal number, IBAN, address) before they reach the database. */
interface FieldCipher {
    /** Seals [plaintext] for one column of one case; the pair is bound to the ciphertext so it cannot move to another row. */
    fun encrypt(
        plaintext: String,
        caseId: UUID,
        column: String,
    ): EncryptedValue

    /** Opens [value]; fails with [FieldCipherException] for an unknown key id, a changed ciphertext or another row or column. */
    fun decrypt(
        value: EncryptedValue,
        caseId: UUID,
        column: String,
    ): String
}
