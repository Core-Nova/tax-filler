package bg.taxfiller.filing.crypto

import java.util.UUID
import javax.crypto.SecretKey

/** The data key (DEK) of one taxpayer, unwrapped; lives in memory only (a bounded cache with a time to live). */
class TaxpayerKey(
    val taxpayerId: UUID,
    val key: SecretKey,
) {
    /** Never prints the key. */
    override fun toString(): String = "TaxpayerKey(taxpayerId=$taxpayerId)"
}

/**
 * Where [TaxpayerFieldCipher] gets the data key of a case's taxpayer (AC09). Implemented by the service layer
 * (`TaxpayerKeyService`), which owns the wrapped keys, the flag and the cache.
 */
interface TaxpayerKeys {
    /**
     * The key new values of [caseId] are sealed with: the taxpayer's DEK (created on first use), or null when the
     * taxpayer's values are still sealed with the service-wide field key (flag `privacy.taxpayer_keys` off for them).
     * An unknown case gives null. Fails with [FieldCipherException] when the taxpayer's key was shredded.
     */
    fun writeKey(caseId: UUID): TaxpayerKey?

    /** The DEK of [caseId]'s taxpayer for a value sealed with it; [FieldCipherException] when it is gone (shredded). */
    fun readKey(caseId: UUID): TaxpayerKey

    companion object {
        /**
         * The key id stored in `<col>_kid` for a value sealed with the taxpayer's DEK (format version 1). A colon is not
         * allowed in the ids of FILING_FIELD_KEYS, so it never names a service-wide key.
         */
        const val DEK_KEY_ID = "dek:1"

        /** True for a stored key id that names a taxpayer's DEK rather than a service-wide field key. */
        fun isDataKeyId(keyId: String?): Boolean = keyId != null && keyId.startsWith("dek:")
    }
}
