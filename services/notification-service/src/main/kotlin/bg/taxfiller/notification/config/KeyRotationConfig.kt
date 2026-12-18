package bg.taxfiller.notification.config

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.event.ResealScheduler
import bg.taxfiller.notification.model.TokenCipher
import bg.taxfiller.notification.repository.DeviceTokenRepository
import bg.taxfiller.notification.repository.DeviceTokenResealRepository
import bg.taxfiller.notification.repository.JdbcDeviceTokenResealRepository
import bg.taxfiller.notification.service.DeviceTokenReseal
import bg.taxfiller.security.rotation.KeyRotationJob
import bg.taxfiller.security.rotation.KeyUsageSink
import bg.taxfiller.web.KeyUsageGauges
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling

/** The device token key rotation (P07): the re-seal job over `device_token` and its report. */
@Configuration
class KeyRotationConfig {
    @Bean
    fun deviceTokenResealRepository(jdbc: JdbcClient): DeviceTokenResealRepository = JdbcDeviceTokenResealRepository(jdbc)

    @Bean
    fun deviceTokenReseal(
        store: DeviceTokenResealRepository,
        devices: DeviceTokenRepository,
        cipher: TokenCipher,
        tx: TransactionRunner,
    ): DeviceTokenReseal = DeviceTokenReseal(store, devices, cipher, tx)

    @Bean
    fun keyRotationJob(
        reseal: DeviceTokenReseal,
        cipher: TokenCipher,
        @Value("\${taxfiller.notification.crypto.reseal-batch:200}") batch: Int,
        registry: ObjectProvider<MeterRegistry>,
    ): KeyRotationJob {
        val sink = registry.ifAvailable?.let { KeyUsageGauges(it) } ?: KeyUsageSink { _, _ -> }
        return KeyRotationJob(SERVICE, listOf(reseal), cipher.activeKeyId, batch, sink)
    }

    private companion object {
        const val SERVICE = "notification-service"
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.notification.crypto", name = ["reseal-enabled"], havingValue = "true", matchIfMissing = true)
class ResealSchedulingConfig {
    @Bean
    fun resealScheduler(job: KeyRotationJob): ResealScheduler = ResealScheduler(job)
}
