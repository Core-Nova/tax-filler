package bg.taxfiller.notification

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.crypto.AesGcmTokenCipher
import bg.taxfiller.notification.crypto.TokenKeys
import bg.taxfiller.notification.entity.SealedDeviceToken
import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.model.SealedToken
import bg.taxfiller.notification.repository.DeviceTokenRepository
import bg.taxfiller.notification.repository.DeviceTokenResealRepository
import bg.taxfiller.notification.repository.JdbcDeviceTokenResealRepository
import bg.taxfiller.notification.service.DeviceTokenReseal
import bg.taxfiller.notification.service.DeviceTokenService
import bg.taxfiller.security.rotation.KeyRotationJob
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Clock
import java.util.UUID
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

/**
 * P07, token key rotation end to end on the service's database: a device registered with the first key (the development
 * key the test application runs with) → a second key added and made active → the token still opens and registering it
 * again finds the same device → the re-seal job moves the token and its index → the first key removed → the token still
 * opens and the device is still found. A stale twin made under the new key is folded into one device. The job is kept to
 * the test's own devices.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false", "taxfiller.notification.crypto.reseal-enabled=false"])
@Import(TestBeans::class, NoticeTestBeans::class)
class KeyRotationTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
        }
    }

    @Autowired lateinit var devices: DeviceTokenService

    @Autowired lateinit var repository: DeviceTokenRepository

    @Autowired lateinit var mapper: NoticeMapper

    @Autowired lateinit var tx: TransactionRunner

    @Autowired lateinit var clock: Clock

    @Autowired lateinit var jdbc: JdbcClient

    private val k1 = TokenKeys.DEV_KEY_ID
    private val k1Key: SecretKey = TokenKeys.choose("", "", "http://localhost:8081")!!.key(k1)!!
    private val k2Key: SecretKey = SecretKeySpec(ByteArray(32) { 7 }, "AES")
    private val both = AesGcmTokenCipher(TokenKeys(mapOf(k1 to k1Key, "k2" to k2Key), "k2"))
    private val only2 = AesGcmTokenCipher(TokenKeys(mapOf("k2" to k2Key), "k2"))

    /** The job's store, kept to [account]'s devices. */
    private inner class OneAccount(
        private val account: UUID,
        private val inner: DeviceTokenResealRepository,
    ) : DeviceTokenResealRepository by inner {
        override fun due(
            activeKeyId: String,
            after: SealedDeviceToken?,
            limit: Int,
        ): List<SealedDeviceToken> {
            val mine = repository.forAccount(account).map { it.id }.toSet()
            return inner.due(activeKeyId, after, Int.MAX_VALUE).filter { it.id in mine }.take(limit)
        }

        override fun usage(): Map<String, Long> =
            repository
                .forAccount(account)
                .groupingBy { it.keyId }
                .eachCount()
                .mapValues { it.value.toLong() }
    }

    private fun job(account: UUID) =
        KeyRotationJob(
            "notification-service",
            listOf(DeviceTokenReseal(OneAccount(account, JdbcDeviceTokenResealRepository(jdbc)), repository, both, tx)),
            "k2",
            batch = 1,
        )

    private fun token() = "ExponentPushToken[rotation${UUID.randomUUID().toString().replace("-", "").take(16)}]"

    @Test
    fun `old tokens stay readable and their devices found while the job moves them, and need no old key afterwards`() {
        val account = UUID.randomUUID()
        val token = token()
        val device = devices.register(account, token, "ios").device.id
        devices.register(account, token(), "android")
        val job = job(account)
        job.report().single().rowsByKeyId shouldBe mapOf(k1 to 2L)

        val during = DeviceTokenService(repository, both, mapper, tx, clock)
        during.register(account, token, "ios").created shouldBe false
        opened(account, device, both) shouldBe token

        job.resealAll() shouldBe 2
        job.resealAll() shouldBe 0
        job.report().single().oldRows shouldBe 0

        opened(account, device, only2) shouldBe token
        val after = DeviceTokenService(repository, only2, mapper, tx, clock).register(account, token, "ios")
        after.created shouldBe false
        after.device.id shouldBe device
        repository.forAccount(account).size shouldBe 2
    }

    @Test
    fun `a device registered again under the new key alone is folded into one device`() {
        val account = UUID.randomUUID()
        val token = token()
        devices.register(account, token, "ios")
        val twin = DeviceTokenService(repository, only2, mapper, tx, clock).register(account, token, "ios")
        twin.created shouldBe true
        repository.forAccount(account).size shouldBe 2

        job(account).resealAll() shouldBe 1

        repository.forAccount(account).map { it.id } shouldBe listOf(twin.device.id)
    }

    private fun opened(
        account: UUID,
        device: UUID,
        cipher: AesGcmTokenCipher,
    ): String {
        val row = repository.forAccount(account).single { it.id == device }
        return cipher.open(SealedToken(row.keyId, row.tokenSealed), row.id.toString())
    }
}
