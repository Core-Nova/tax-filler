package bg.taxfiller.filing.config

import bg.taxfiller.filing.crypto.AesGcmFieldCipher
import bg.taxfiller.filing.crypto.DevelopmentKeyProvider
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.crypto.KeyProvider
import bg.taxfiller.filing.crypto.KeyProviders
import bg.taxfiller.filing.crypto.TaxpayerFieldCipher
import bg.taxfiller.filing.crypto.TaxpayerKeys
import bg.taxfiller.filing.event.TaxpayerKeyScheduler
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.repository.SealedColumnRepository
import bg.taxfiller.filing.repository.TaxpayerKeyRepository
import bg.taxfiller.filing.service.TaxpayerKeyCaches
import bg.taxfiller.filing.service.TaxpayerKeyService
import bg.taxfiller.filing.service.TaxpayerResealService
import bg.taxfiller.security.envelope.DataKeyWrapper
import bg.taxfiller.security.envelope.KeyRing
import bg.taxfiller.security.envelope.TtlCache
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock
import java.time.Duration

/**
 * `taxfiller.filing.crypto`: the field keys (`FILING_FIELD_KEYS`) and the id new values are sealed with; AC09: the
 * key-encryption keys of the taxpayers' data keys (`FILING_DATA_KEKS`, `FILING_DATA_KEK_ACTIVE`; empty = the field keys
 * are the KEK ring), the cache of unwrapped data keys, and the re-seal job.
 */
@ConfigurationProperties("taxfiller.filing.crypto")
data class FieldCryptoProperties(
    val keys: String = "",
    val activeKey: String = "",
    val dataKeks: String = "",
    val dataKekActive: String = "",
    val dataKeyCacheTtl: Duration = Duration.ofMinutes(5),
    val dataKeyCacheSize: Int = 10_000,
    val resealBatch: Int = 200,
)

/** Wiring for the field encryption of personal data: service-wide field keys and the taxpayers' data keys (AC09). */
@Configuration
@EnableConfigurationProperties(FieldCryptoProperties::class)
class CryptoConfig {
    /** Refuses the development key behind an https issuer, as identity-service does for its second-factor key. */
    @Bean
    fun fieldKeyProvider(
        props: FieldCryptoProperties,
        @Value("\${taxfiller.security.issuer}") issuer: String,
    ): KeyProvider = KeyProviders.create(props.keys, props.activeKey, issuer)

    /**
     * The cipher every sealed column goes through. The data keys are looked up lazily: the Flyway migration V24 uses this
     * cipher, and the key service's JDBC beans wait for Flyway, so a direct dependency would be a cycle.
     */
    @Bean
    fun fieldCipher(
        keys: KeyProvider,
        taxpayerKeys: ObjectProvider<TaxpayerKeys>,
    ): FieldCipher = TaxpayerFieldCipher(AesGcmFieldCipher(keys), taxpayerKeys::getObject)

    /** The KEK ring: FILING_DATA_KEKS when set, else the field keys (separate keys are the recommended setup). */
    @Bean
    fun dataKeyWrapper(
        props: FieldCryptoProperties,
        keys: KeyProvider,
    ): DataKeyWrapper {
        val ring =
            when {
                props.dataKeks.isNotBlank() -> KeyRing.parse(props.dataKeks, props.dataKekActive, "FILING_DATA_KEKS")
                props.keys.isNotBlank() -> KeyRing.parse(props.keys, props.activeKey, "FILING_FIELD_KEYS")
                else -> KeyRing(mapOf(keys.activeKeyId to checkNotNull(DevelopmentKeyProvider.key(keys.activeKeyId))), keys.activeKeyId)
            }
        return DataKeyWrapper(ring)
    }
}

/** AC09: the taxpayers' data keys (service, caches) and the re-seal job; apart from [CryptoConfig] because they need a clock. */
@Configuration
class TaxpayerKeyConfig(
    private val clock: Clock,
) {
    @Bean
    fun taxpayerKeyService(
        repository: TaxpayerKeyRepository,
        wrapper: DataKeyWrapper,
        flags: FeatureFlags,
        transactions: PlatformTransactionManager,
        caches: TaxpayerKeyCaches,
    ): TaxpayerKeyService = TaxpayerKeyService(repository, wrapper, flags, NewTransactionRunner(transactions), clock, caches)

    /** Unwrapped data keys for `data-key-cache-ttl`; the taxpayer of a case (it never changes) for an hour. */
    @Bean
    fun taxpayerKeyCaches(props: FieldCryptoProperties): TaxpayerKeyCaches =
        TaxpayerKeyCaches(
            TtlCache(props.dataKeyCacheTtl, props.dataKeyCacheSize, clock),
            TtlCache(Duration.ofHours(1), props.dataKeyCacheSize, clock),
        )

    @Bean
    fun taxpayerResealService(
        repository: SealedColumnRepository,
        cipher: FieldCipher,
        keys: TaxpayerKeyService,
        fieldKeys: KeyProvider,
    ): TaxpayerResealService = TaxpayerResealService(repository, cipher, keys, fieldKeys.activeKeyId)
}

/** The AC09 timer (rewrap and re-seal); on by default, off with `taxfiller.filing.crypto.reseal-enabled=false` (tests). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.filing.crypto", name = ["reseal-enabled"], havingValue = "true", matchIfMissing = true)
class TaxpayerKeySchedulingConfig {
    @Bean
    fun taxpayerKeyScheduler(
        keys: TaxpayerKeyService,
        reseal: TaxpayerResealService,
        props: FieldCryptoProperties,
    ): TaxpayerKeyScheduler = TaxpayerKeyScheduler(keys, reseal, props.resealBatch)
}
