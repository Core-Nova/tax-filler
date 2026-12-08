package bg.taxfiller.practice.client

import bg.taxfiller.practice.model.SignatureTicket
import bg.taxfiller.practice.model.SigningRequest

/**
 * The e-signature provider behind one interface (design: a simple e-signature for proposals, a qualified one where the
 * law asks `[verify]`). It starts a signing request and tells whether a callback really comes from it.
 */
interface SignatureProvider {
    /** Asks the provider to have the proposal signed; the provider calls `/v1/proposals/{id}/sign-callback` later. */
    fun requestSignature(request: SigningRequest): SignatureTicket

    /** Whether [signature] (header `X-Signature`) is the provider's signature of the raw callback [body]. */
    fun verifyCallback(
        body: ByteArray,
        signature: String?,
    ): Boolean
}
