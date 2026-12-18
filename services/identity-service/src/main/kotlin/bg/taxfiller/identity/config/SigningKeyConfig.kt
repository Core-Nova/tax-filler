package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.model.RotationPolicy
import bg.taxfiller.identity.model.SigningKeySet
import bg.taxfiller.identity.repository.SigningKeyRepository
import bg.taxfiller.identity.service.AesGcmKeyWrapper
import bg.taxfiller.identity.service.KeyWrapper
import bg.taxfiller.identity.service.KeyedKeyWrapper
import bg.taxfiller.identity.service.RsaSigningKeyGenerator
import bg.taxfiller.identity.service.SigningKeyGenerator
import bg.taxfiller.identity.service.SigningKeyService
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.envelope.KeyRing
import com.nimbusds.jose.jwk.JWK
import com.nimbusds.jose.jwk.JWKSelector
import com.nimbusds.jose.jwk.JWKSet
import com.nimbusds.jose.jwk.source.JWKSource
import com.nimbusds.jose.proc.SecurityContext
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder
import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * What this replica currently knows about the signing keys, refreshed from the database when older than [ttl] or asked to.
 * Signing always uses the key the database marks active; verification and the JWKS use every published and active key.
 */
class SigningKeyRing(
    private val service: SigningKeyService,
    private val clock: Clock,
    private val ttl: Duration,
) {
    private class Snapshot(
        val keys: SigningKeySet,
        val loadedAt: Instant,
    )

    @Volatile private var snapshot: Snapshot? = null

    fun reload() {
        snapshot = Snapshot(service.load(), clock.instant())
    }

    fun published(): List<JWK> = current().keys.published

    /** The key to sign with. A database without an active key (a replica that starts first, or a wiped table) gets one first. */
    fun active() =
        current().keys.active ?: run {
            service.tick()
            reload()
            checkNotNull(snapshot?.keys?.active) { "no active signing key" }
        }

    /** A token named a key id this replica does not know: look again, but not more often than every few seconds. */
    fun reloadOnMiss() {
        val last = snapshot?.loadedAt
        if (last == null || last.plus(MISS_RELOAD_AFTER).isBefore(clock.instant())) reload()
    }

    private fun current(): Snapshot {
        val seen = snapshot
        if (seen != null && seen.loadedAt.plus(ttl).isAfter(clock.instant())) return seen
        reload()
        return checkNotNull(snapshot)
    }

    private companion object {
        val MISS_RELOAD_AFTER: Duration = Duration.ofSeconds(5)
    }
}

/** Public keys of every published and active key: the JWKS endpoint and the decoder for incoming tokens. No private key leaves the ring this way. */
class PublishedKeysJwkSource(
    private val ring: SigningKeyRing,
) : JWKSource<SecurityContext> {
    override fun get(
        selector: JWKSelector,
        context: SecurityContext?,
    ): List<JWK> {
        val found = selector.select(JWKSet(ring.published()))
        if (found.isNotEmpty()) return found
        ring.reloadOnMiss()
        return selector.select(JWKSet(ring.published()))
    }
}

/** Only the active key, private half included: the signer must find exactly one key. */
class ActiveKeyJwkSource(
    private val ring: SigningKeyRing,
) : JWKSource<SecurityContext> {
    override fun get(
        selector: JWKSelector,
        context: SecurityContext?,
    ): List<JWK> = selector.select(JWKSet(ring.active()))
}

/** Persisted signing keys with rotation (D08); see SigningKeyService for the life cycle and SKILL.md for the runbook. */
@Configuration
class SigningKeyConfig {
    /**
     * Refuses the development KEK behind https, and a KEK that is not 32 bytes of base64. With `IDENTITY_SIGNING_KEKS`
     * (P07) new keys name their KEK; `IDENTITY_SIGNING_KEK` then only opens keys wrapped before (the development KEK is
     * not used at all behind https).
     */
    @Bean
    fun keyWrapper(props: IdentityProperties): KeyWrapper {
        val https = props.issuer.startsWith("https://")
        val signing = props.signing
        val dev = signing.kek == IdentityProperties.Signing.DEV_SIGNING_KEK
        if (signing.keks.isBlank()) {
            check(!(https && dev)) { "IDENTITY_SIGNING_KEK must be set when the issuer is https" }
            return KeyedKeyWrapper(null, AesGcmKeyWrapper.fromBase64(signing.kek))
        }
        val ring = KeyRing.parse(signing.keks, signing.activeKek, "IDENTITY_SIGNING_KEKS")
        val legacy = if ((https && dev) || signing.kek.isBlank()) null else AesGcmKeyWrapper.fromBase64(signing.kek)
        return KeyedKeyWrapper(ring, legacy)
    }

    @Bean
    fun signingKeyGenerator(): SigningKeyGenerator = RsaSigningKeyGenerator()

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun signingKeyService(
        keys: SigningKeyRepository,
        identityTransactions: TransactionRunner,
        keyWrapper: KeyWrapper,
        generator: SigningKeyGenerator,
        clock: Clock,
        props: IdentityProperties,
    ): SigningKeyService {
        val signing = props.signing
        check(signing.retireAfter > Duration.ofMinutes(props.accessTokenMinutes)) {
            "taxfiller.identity.signing.retire-after must exceed the access token lifetime"
        }
        return SigningKeyService(
            keys,
            identityTransactions,
            keyWrapper,
            generator,
            clock,
            RotationPolicy(signing.rotationPeriod, signing.activationDelay, signing.retireAfter),
        )
    }

    @Bean
    fun signingKeyRing(
        service: SigningKeyService,
        clock: Clock,
        props: IdentityProperties,
    ): SigningKeyRing = SigningKeyRing(service, clock, props.signing.cacheTtl)

    /** What `/oauth2/jwks` serves and the token decoders verify with: all published and active keys, public halves. */
    @Bean
    fun jwkSource(ring: SigningKeyRing): JWKSource<SecurityContext> = PublishedKeysJwkSource(ring)

    /** Signs with the active key and puts its `kid` in the header. */
    @Bean
    fun jwtEncoder(ring: SigningKeyRing): JwtEncoder = NimbusJwtEncoder(ActiveKeyJwkSource(ring))

    /** Creates the first key if there is none and fails the start when the stored active key cannot be opened with this KEK. */
    @Bean
    fun signingKeyStartup(
        service: SigningKeyService,
        ring: SigningKeyRing,
    ): ApplicationRunner =
        ApplicationRunner {
            service.tick()
            ring.reload()
            ring.active()
        }
}

/** Calls the rotation check on a timer in every replica; the advisory lock makes one of them do it. */
class SigningKeyScheduler(
    private val service: SigningKeyService,
    private val ring: SigningKeyRing,
) {
    private val log = LoggerFactory.getLogger(SigningKeyScheduler::class.java)

    @Scheduled(fixedDelayString = "\${taxfiller.identity.signing.check-interval:PT5M}", initialDelayString = "PT1M")
    fun tick() {
        try {
            service.tick()
            ring.reload()
        } catch (e: Exception) {
            // never the message: it could name a key; the cause class is enough to tell a database from a KEK problem
            log.error("signing key check failed error={}", e.javaClass.simpleName)
        }
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.identity.signing", name = ["scheduler-enabled"], havingValue = "true", matchIfMissing = true)
class SigningKeySchedulingConfig {
    @Bean
    fun signingKeyScheduler(
        service: SigningKeyService,
        ring: SigningKeyRing,
    ): SigningKeyScheduler = SigningKeyScheduler(service, ring)
}
