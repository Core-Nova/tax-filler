package bg.taxfiller.filing

import bg.taxfiller.filing.crypto.AesGcmFieldCipher
import bg.taxfiller.filing.crypto.DevelopmentKeyProvider
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.crypto.KeyProvider
import bg.taxfiller.filing.crypto.TaxpayerFieldCipher
import bg.taxfiller.filing.crypto.TaxpayerKeys
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.service.TaxpayerKeyCaches
import bg.taxfiller.filing.service.TaxpayerKeyService
import bg.taxfiller.filing.service.TaxpayerResealService
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.envelope.DataKeyWrapper
import bg.taxfiller.security.envelope.TtlCache
import io.kotest.matchers.collections.shouldContainOnly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** AC09 with flag `privacy.taxpayer_keys` off (default): the service-wide key as before, and data-key values still read. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class TaxpayerKeysOffTest : TaxpayerKeyTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    @Autowired lateinit var cipher: FieldCipher

    @Autowired lateinit var fieldKeys: KeyProvider

    @Autowired lateinit var wrapper: DataKeyWrapper

    @Autowired lateinit var reseal: TaxpayerResealService

    @Test
    fun `off, values are sealed with the service-wide key, no data key is made and the job leaves them`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }

        keyIds(case.id) shouldContainOnly setOf(DevelopmentKeyProvider.DEV_KEY_ID)
        keyRepository.find(UUID.fromString(owner)) shouldBe null
        reseal.resealAll(50)
        keyIds(case.id) shouldContainOnly setOf(DevelopmentKeyProvider.DEV_KEY_ID)
    }

    @Test
    fun `off, a value an instance with the flag on sealed with the data key is still read`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }
        val before = detailsOf(case.id)
        val on = TaxpayerFieldCipher(AesGcmFieldCipher(fieldKeys), { flagOnKeys() })
        val document = on.encrypt(cipher.decrypt(sealedDocument(case.id), case.id, "details_enc"), case.id, "details_enc")
        jdbc
            .sql("update taxpayer_details set details_enc = ?, details_kid = ? where case_id = ?")
            .params(document.payload, document.keyId, case.id)
            .update()

        sealedDocument(case.id).keyId shouldBe TaxpayerKeys.DEK_KEY_ID
        detailsOf(case.id) shouldBe before
        getJson("/v1/cases/${case.id}/details?reveal=egn", bearer(owner)).andExpect {
            status { isOk() }
            jsonPath("$.stored.egn") { value(person.egn) }
        }
    }

    private fun flagOnKeys(): TaxpayerKeyService =
        TaxpayerKeyService(
            keyRepository,
            wrapper,
            object : FeatureFlags {
                override fun enabled(
                    key: String,
                    subject: String?,
                ) = true
            },
            object : TransactionRunner {
                override fun <T> inTransaction(block: () -> T): T = block()
            },
            FIXED_CLOCK,
            TaxpayerKeyCaches(
                TtlCache(Duration.ofMinutes(1), 10, FIXED_CLOCK),
                TtlCache(Duration.ofMinutes(1), 10, FIXED_CLOCK),
            ),
        )
}

private val FIXED_CLOCK: Clock = Clock.fixed(Instant.parse("2026-12-09T10:00:00Z"), ZoneOffset.UTC)
