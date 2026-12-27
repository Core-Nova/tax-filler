package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.crypto.FieldCipher
import bg.taxfiller.accounting.crypto.FieldKeys
import bg.taxfiller.accounting.event.ResealScheduler
import bg.taxfiller.accounting.repository.JdbcSealedContentRepository
import bg.taxfiller.accounting.service.FirmTransactions
import bg.taxfiller.accounting.service.SealedContentReseal
import bg.taxfiller.accounting.service.SealedValues
import bg.taxfiller.security.rotation.KeyRotationJob
import bg.taxfiller.security.rotation.KeyUsageSink
import bg.taxfiller.web.KeyUsageGauges
import com.fasterxml.jackson.databind.ObjectMapper
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling

/** The field keys that seal the personal data of payroll, and their rotation (P07). */
@Configuration
class KeyRotationConfig {
    @Bean
    fun fieldCipher(
        props: AccountingProperties,
        @Value("\${taxfiller.security.issuer}") issuer: String,
    ): FieldCipher = FieldCipher(FieldKeys.ring(props.crypto.fieldKeys, props.crypto.activeKey, issuer))

    @Bean
    fun sealedContentRepository(jdbc: JdbcClient): JdbcSealedContentRepository = JdbcSealedContentRepository(jdbc)

    @Bean
    fun sealedValues(
        store: JdbcSealedContentRepository,
        cipher: FieldCipher,
        json: ObjectMapper,
    ): SealedValues = SealedValues(store, cipher, json)

    @Bean
    fun keyRotationJob(
        store: JdbcSealedContentRepository,
        cipher: FieldCipher,
        transactions: FirmTransactions,
        props: AccountingProperties,
        registry: ObjectProvider<MeterRegistry>,
    ): KeyRotationJob {
        val sink = registry.ifAvailable?.let { KeyUsageGauges(it) } ?: KeyUsageSink { _, _ -> }
        val reseal = SealedContentReseal(store, cipher, transactions)
        return KeyRotationJob(SERVICE, listOf(reseal), cipher.activeKeyId, props.crypto.resealBatch, sink)
    }

    private companion object {
        const val SERVICE = "accounting-service"
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.accounting.crypto", name = ["reseal-enabled"], havingValue = "true", matchIfMissing = true)
class ResealSchedulingConfig {
    @Bean
    fun resealScheduler(job: KeyRotationJob): ResealScheduler = ResealScheduler(job)
}
