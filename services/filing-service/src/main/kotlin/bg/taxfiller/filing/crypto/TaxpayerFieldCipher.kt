package bg.taxfiller.filing.crypto

import bg.taxfiller.security.envelope.AesGcm
import bg.taxfiller.security.envelope.EnvelopeException
import java.util.Base64
import java.util.UUID

/**
 * The [FieldCipher] of AC09: seals a case's personal fields with its taxpayer's data key (key id
 * [TaxpayerKeys.DEK_KEY_ID]) when [TaxpayerKeys.writeKey] gives one, else with the service-wide field key ([legacy]).
 * Opens both kinds by the stored key id, whatever the flag says now, so switching the flag off never makes data
 * unreadable. The associated data of a DEK-sealed value is `taxpayerId|caseId|column`: bound to its row, column and
 * owner. Never logs or reports a value.
 */
class TaxpayerFieldCipher(
    private val legacy: FieldCipher,
    private val keys: () -> TaxpayerKeys,
    private val gcm: AesGcm = AesGcm(),
) : FieldCipher {
    override fun encrypt(
        plaintext: String,
        caseId: UUID,
        column: String,
    ): EncryptedValue {
        val key = keys().writeKey(caseId) ?: return legacy.encrypt(plaintext, caseId, column)
        val sealed = gcm.seal(key.key, plaintext.toByteArray(Charsets.UTF_8), associatedData(key, caseId, column))
        return EncryptedValue(TaxpayerKeys.DEK_KEY_ID, Base64.getEncoder().encodeToString(sealed))
    }

    override fun decrypt(
        value: EncryptedValue,
        caseId: UUID,
        column: String,
    ): String {
        if (!TaxpayerKeys.isDataKeyId(value.keyId)) return legacy.decrypt(value, caseId, column)
        if (value.keyId != TaxpayerKeys.DEK_KEY_ID) throw FieldCipherException("unknown key id ${value.keyId}")
        val key = keys().readKey(caseId)
        val raw =
            try {
                Base64.getDecoder().decode(value.payload)
            } catch (_: IllegalArgumentException) {
                throw FieldCipherException("the stored value is not readable")
            }
        return try {
            String(gcm.open(key.key, raw, associatedData(key, caseId, column)), Charsets.UTF_8)
        } catch (_: EnvelopeException) {
            throw FieldCipherException("the stored value could not be opened")
        }
    }

    private fun associatedData(
        key: TaxpayerKey,
        caseId: UUID,
        column: String,
    ): ByteArray = "${key.taxpayerId}|$caseId|$column".toByteArray(Charsets.UTF_8)
}
