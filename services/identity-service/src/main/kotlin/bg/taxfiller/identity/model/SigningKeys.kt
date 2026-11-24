package bg.taxfiller.identity.model

import com.nimbusds.jose.jwk.JWK
import com.nimbusds.jose.jwk.RSAKey
import java.time.Duration

/** A freshly generated key pair: the public JWK as JSON and the private key as PKCS#8 bytes. */
class GeneratedKey(
    val kid: String,
    val algorithm: String,
    val publicJwk: String,
    val privatePkcs8: ByteArray,
)

/** What this replica needs to sign and to verify: the public JWKs to serve (published and active) and the active key with its private half. */
class SigningKeySet(
    val published: List<JWK>,
    val active: RSAKey?,
)

/** When keys rotate. */
data class RotationPolicy(
    /** Age of the active key after which a successor is created. */
    val rotationPeriod: Duration,
    /** How long a new key is only published before it signs, so every replica and resource server has fetched it. */
    val activationDelay: Duration,
    /** How long a replaced key stays published: longer than any token it signed lives. */
    val retireAfter: Duration,
)
