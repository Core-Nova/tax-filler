package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.SigningKeyEntity
import bg.taxfiller.identity.model.GeneratedKey
import bg.taxfiller.identity.model.RotationPolicy
import bg.taxfiller.identity.model.SigningKeySet
import bg.taxfiller.identity.repository.SigningKeyRepository
import bg.taxfiller.messaging.TransactionRunner
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.jwk.KeyUse
import com.nimbusds.jose.jwk.RSAKey
import org.slf4j.LoggerFactory
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPrivateKey
import java.security.interfaces.RSAPublicKey
import java.security.spec.PKCS8EncodedKeySpec
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** Makes new signing key pairs. */
fun interface SigningKeyGenerator {
    fun generate(): GeneratedKey
}

/** RSA 2048, RS256: what the token endpoint has always signed with. */
class RsaSigningKeyGenerator : SigningKeyGenerator {
    override fun generate(): GeneratedKey {
        val pair = KeyPairGenerator.getInstance("RSA").apply { initialize(KEY_BITS) }.generateKeyPair()
        val kid = UUID.randomUUID().toString()
        val publicJwk =
            RSAKey
                .Builder(pair.public as RSAPublicKey)
                .keyID(kid)
                .keyUse(KeyUse.SIGNATURE)
                .algorithm(JWSAlgorithm.RS256)
                .build()
                .toPublicJWK()
                .toJSONString()
        return GeneratedKey(kid, JWSAlgorithm.RS256.name, publicJwk, pair.private.encoded)
    }

    private companion object {
        const val KEY_BITS = 2048
    }
}

/**
 * The life of the token signing keys (D08), shared by every replica through the `signing_key` table.
 *
 * `new key: published (in the JWKS, not signing)` after the activation delay `active (signs)`, the former active key
 * stays `published` for the overlap, then `retired`. [tick] does whatever is due at the clock's time; any replica may call
 * it at any time, a transaction-scoped advisory lock lets one at a time look and change, so a due rotation happens once.
 */
class SigningKeyService(
    private val keys: SigningKeyRepository,
    private val transactions: TransactionRunner,
    private val wrapper: KeyWrapper,
    private val generator: SigningKeyGenerator,
    private val clock: Clock,
    private val policy: RotationPolicy,
) {
    private val log = LoggerFactory.getLogger(SigningKeyService::class.java)

    /** Does what is due now: first key, retire, activate, rotate. Returns true when anything changed. */
    fun tick(): Boolean =
        transactions.inTransaction {
            keys.lockRotation()
            val now = clock.instant()
            val all = keys.findAll()
            val active = all.firstOrNull { it.state == SigningKeyEntity.STATE_ACTIVE }
            if (active == null) {
                recoverActive(all, now)
                true
            } else {
                retireDue(all, now) or activateDue(all, active, now) or rotateDue(all, active, now)
            }
        }

    /** The keys to serve and the key to sign with, read now from the database. The private key of the active key is opened here and nowhere else. */
    fun load(): SigningKeySet {
        val served = keys.findServed()
        val active = served.firstOrNull { it.state == SigningKeyEntity.STATE_ACTIVE }
        return SigningKeySet(served.map { RSAKey.parse(it.publicJwk) }, active?.let(::open))
    }

    /** No active key: the very first start, or every key was lost. A waiting key signs right away, otherwise a new one does. */
    private fun recoverActive(
        all: List<SigningKeyEntity>,
        now: Instant,
    ) {
        val waiting = all.firstOrNull { it.isPending }
        if (waiting != null) {
            open(waiting)
            keys.activate(waiting.kid, now)
            log.warn("signing key activated without an active key kid={}", waiting.kid)
        } else {
            val created = create(now, active = true)
            log.info("first signing key created kid={}", created.kid)
        }
    }

    private fun retireDue(
        all: List<SigningKeyEntity>,
        now: Instant,
    ): Boolean {
        val due = all.filter { it.state == SigningKeyEntity.STATE_PUBLISHED && it.retireAt != null && !it.retireAt.isAfter(now) }
        due.forEach {
            keys.retire(it.kid, now)
            log.info("signing key retired kid={}", it.kid)
        }
        return due.isNotEmpty()
    }

    /** The waiting key takes over when its time has come and this replica can open it (a replica with another KEK must not break signing). */
    private fun activateDue(
        all: List<SigningKeyEntity>,
        active: SigningKeyEntity,
        now: Instant,
    ): Boolean {
        val waiting = all.firstOrNull { it.isPending && it.activateAt != null && !it.activateAt.isAfter(now) } ?: return false
        open(waiting)
        keys.demote(active.kid, now.plus(policy.retireAfter))
        keys.activate(waiting.kid, now)
        log.info(
            "signing key activated kid={} previous={} previousPublishedUntil={}",
            waiting.kid,
            active.kid,
            now.plus(policy.retireAfter),
        )
        return true
    }

    private fun rotateDue(
        all: List<SigningKeyEntity>,
        active: SigningKeyEntity,
        now: Instant,
    ): Boolean {
        val since = active.activatedAt ?: active.createdAt
        if (all.any { it.isPending } || since.plus(policy.rotationPeriod).isAfter(now)) return false
        val created = create(now, active = false)
        log.info("signing key published kid={} activatesAt={}", created.kid, created.activateAt)
        return true
    }

    private fun create(
        now: Instant,
        active: Boolean,
    ): SigningKeyEntity {
        val generated = generator.generate()
        val entity =
            SigningKeyEntity(
                kid = generated.kid,
                algorithm = generated.algorithm,
                state = if (active) SigningKeyEntity.STATE_ACTIVE else SigningKeyEntity.STATE_PUBLISHED,
                publicJwk = generated.publicJwk,
                privateKeyEnc = wrapper.wrap(generated.kid, generated.privatePkcs8),
                createdAt = now,
                activateAt = if (active) null else now.plus(policy.activationDelay),
                activatedAt = if (active) now else null,
                retireAt = null,
                retiredAt = null,
            )
        keys.insert(entity)
        return entity
    }

    private fun open(key: SigningKeyEntity): RSAKey {
        val sealed = key.privateKeyEnc ?: throw KeyWrapException("signing key ${key.kid} has no private key")
        val pkcs8 = wrapper.unwrap(key.kid, sealed)
        val private = KeyFactory.getInstance("RSA").generatePrivate(PKCS8EncodedKeySpec(pkcs8)) as RSAPrivateKey
        return RSAKey.Builder(RSAKey.parse(key.publicJwk)).privateKey(private).build()
    }
}
