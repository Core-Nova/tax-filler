package bg.taxfiller.filing

import bg.taxfiller.filing.crypto.AesGcmFieldCipher
import bg.taxfiller.filing.crypto.DevelopmentKeyProvider
import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.crypto.FieldCipherException
import bg.taxfiller.filing.crypto.KeyProvider
import bg.taxfiller.filing.crypto.TaxpayerFieldCipher
import bg.taxfiller.filing.crypto.TaxpayerKeys
import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.filing.repository.TaxpayerKeyRepository
import bg.taxfiller.filing.service.TaxpayerKeyCaches
import bg.taxfiller.filing.service.TaxpayerKeyService
import bg.taxfiller.filing.service.TaxpayerResealService
import bg.taxfiller.filing.service.UserErasureService
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.envelope.DataKeyWrapper
import bg.taxfiller.security.envelope.KeyRing
import bg.taxfiller.security.envelope.TtlCache
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainOnly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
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
import java.util.Base64
import java.util.UUID

/** What every AC09 test reads straight from the database. */
abstract class TaxpayerKeyTestBase : CaseApiTestBase() {
    @Autowired lateinit var keyRepository: TaxpayerKeyRepository

    @Autowired lateinit var mapper: TaxpayerDetailsMapper

    @Autowired lateinit var detailsRepository: TaxpayerDetailsRepository

    protected fun detailsOf(caseId: UUID) = mapper.toModel(requireNotNull(detailsRepository.find(caseId)))

    /** Every key id stored in the sealed columns of the case's details and history. */
    protected fun keyIds(caseId: UUID): Set<String> {
        val details =
            jdbc
                .sql("select details_kid, egn_kid, iban_kid, address_kid from taxpayer_details where case_id = ?")
                .param(caseId)
                .query { rs, _ -> (1..4).mapNotNull { rs.getString(it) } }
                .single()
        val history =
            jdbc
                .sql("select old_kid, new_kid from case_history where case_id = ?")
                .param(caseId)
                .query { rs, _ -> listOfNotNull(rs.getString(1), rs.getString(2)) }
                .list()
                .flatten()
        return (details + history).toSet()
    }

    protected fun sealedDocument(caseId: UUID): EncryptedValue =
        jdbc
            .sql("select details_enc, details_kid from taxpayer_details where case_id = ?")
            .param(caseId)
            .query { rs, _ -> EncryptedValue(rs.getString(2), rs.getString(1)) }
            .single()
}

/** AC09 with flag `privacy.taxpayer_keys` on: write, read old and new, re-seal, KEK rotation, shred. */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false", "taxfiller.filing.flags.enabled=privacy.taxpayer_keys"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class TaxpayerDataKeyTest : TaxpayerKeyTestBase() {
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

    @Autowired lateinit var keyService: TaxpayerKeyService

    @Autowired lateinit var reseal: TaxpayerResealService

    @Autowired lateinit var erasure: UserErasureService

    @Autowired lateinit var flags: FeatureFlags

    @Test
    fun `a save seals the details and the history with the taxpayer's own key, made once and stored only wrapped`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }
        putAnswer(case.id, bearer(owner), "Q1", "a").andExpect { status { isOk() } }
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }

        keyIds(case.id) shouldContainOnly setOf(TaxpayerKeys.DEK_KEY_ID)
        val stored = requireNotNull(keyRepository.find(UUID.fromString(owner)))
        stored.key?.kekId shouldBe DevelopmentKeyProvider.DEV_KEY_ID
        jdbc
            .sql(
                "select count(*) from taxpayer_data_key where taxpayer_id = ?",
            ).param(UUID.fromString(owner))
            .query(Int::class.java)
            .single() shouldBe
            1
        sealedDocument(case.id).payload shouldNotContain person.egn
        detailsOf(case.id).egn shouldBe person.egn
        getJson("/v1/cases/${case.id}/details?reveal=egn", bearer(owner)).andExpect {
            status { isOk() }
            jsonPath("$.stored.egn") { value(person.egn) }
        }
    }

    @Test
    fun `values sealed with the service key before stay readable and the job moves them to the data key`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }
        val before = detailsOf(case.id)
        rewriteWithServiceKey(case.id)
        keyIds(case.id) shouldContainOnly setOf(DevelopmentKeyProvider.DEV_KEY_ID)
        detailsOf(case.id) shouldBe before

        reseal.resealAll(2) shouldNotBe 0

        keyIds(case.id) shouldContainOnly setOf(TaxpayerKeys.DEK_KEY_ID)
        detailsOf(case.id) shouldBe before
        reseal.resealAll(2) shouldBe 0
    }

    @Test
    fun `after a KEK rotation the job rewraps the keys and a ring without the old KEK still opens them`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }
        val devKek = Base64.getEncoder().encodeToString(devKey().encoded)
        val newKek = Base64.getEncoder().encodeToString(ByteArray(32) { 9 })
        val rotated = service(KeyRing.parse("${DevelopmentKeyProvider.DEV_KEY_ID}:$devKek,k2:$newKek", "k2", "TEST"))

        while (rotated.rewrapBatch(50) > 0) Unit

        keyRepository.find(UUID.fromString(owner))?.key?.kekId shouldBe "k2"
        rotated.keysByKek().keys shouldContainOnly setOf("k2")
        val retired = service(KeyRing.parse("k2:$newKek", "k2", "TEST"))
        TaxpayerFieldCipher(AesGcmFieldCipher(fieldKeys), { retired })
            .decrypt(sealedDocument(case.id), case.id, "details_enc") shouldContain person.egn
    }

    @Test
    fun `a shredded key leaves every copy of the sealed values unreadable and no new key is made`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }
        val backup = sealedDocument(case.id) // what a backup or replica of the row holds
        cipher.decrypt(backup, case.id, "details_enc") shouldNotBe null // the key is cached now

        val auditLog = LoggerFactory.getLogger("audit.crypto") as Logger
        val lines = ListAppender<ILoggingEvent>().also { it.start() }
        auditLog.addAppender(lines)
        try {
            keyService.shred(UUID.fromString(owner), "test") shouldBe true
        } finally {
            auditLog.detachAppender(lines)
        }
        val line = lines.list.single().formattedMessage
        line shouldContain owner
        line shouldNotContain person.egn
        line shouldNotContain person.firstName

        shouldThrow<FieldCipherException> { cipher.decrypt(backup, case.id, "details_enc") }
        shouldThrow<FieldCipherException> { service(null).readKey(case.id) } // a fresh instance, nothing cached
        val tombstone = requireNotNull(keyRepository.find(UUID.fromString(owner)))
        tombstone.key shouldBe null
        tombstone.shreddedAt shouldNotBe null
        shouldThrow<FieldCipherException> { cipher.encrypt("synthetic", case.id, "note_enc") }
    }

    @Test
    fun `account erasure deletes the cases and shreds the taxpayer's key in the same step`() {
        val owner = user()
        val case = newCase(owner)
        putDetails(case.id, bearer(owner), fullDetails()).andExpect { status { isOk() } }
        val backup = sealedDocument(case.id)
        val wrapped = requireNotNull(keyRepository.find(UUID.fromString(owner))?.key)

        erasure.erase(UUID.fromString(owner))

        keyRepository.find(UUID.fromString(owner))?.key shouldBe null
        // the backup's ciphertext with the wrapped key gone: nothing in this database can open it
        jdbc
            .sql(
                "select count(*) from taxpayer_data_key where wrapped_key = ?",
            ).param(wrapped.wrapped)
            .query(Int::class.java)
            .single() shouldBe
            0
        backup.keyId shouldBe TaxpayerKeys.DEK_KEY_ID
        erasure.erase(UUID.fromString(owner)) // a redelivery: still shredded, no error
        keyRepository.find(UUID.fromString(owner))?.key shouldBe null
    }

    private fun service(ring: KeyRing?): TaxpayerKeyService =
        TaxpayerKeyService(
            keyRepository,
            ring?.let { DataKeyWrapper(it) } ?: DataKeyWrapper(KeyRing(mapOf(DevelopmentKeyProvider.DEV_KEY_ID to devKey()), "")),
            flags,
            object : TransactionRunner {
                override fun <T> inTransaction(block: () -> T): T = block()
            },
            FIXED_CLOCK,
            TaxpayerKeyCaches(
                TtlCache(Duration.ofMinutes(5), 10, FIXED_CLOCK),
                TtlCache(Duration.ofMinutes(5), 10, FIXED_CLOCK),
            ),
        )

    private fun devKey() = requireNotNull(DevelopmentKeyProvider.key(DevelopmentKeyProvider.DEV_KEY_ID))

    /** What a row written before AC09 looks like: every sealed column under the service-wide field key. */
    private fun rewriteWithServiceKey(caseId: UUID) {
        val legacy = AesGcmFieldCipher(fieldKeys)
        val row =
            jdbc
                .sql(
                    "select details_enc, details_kid, egn_enc, egn_kid, iban_enc, iban_kid, address_enc, address_kid from taxpayer_details where case_id = ?",
                ).param(caseId)
                .query { rs, _ -> (0 until 4).map { EncryptedValue(rs.getString(2 * it + 2), rs.getString(2 * it + 1)) } }
                .single()
        val columns = listOf("details_enc", "egn_enc", "iban_enc", "address_enc")
        val resealed = row.zip(columns).map { (value, column) -> legacy.encrypt(cipher.decrypt(value, caseId, column), caseId, column) }
        jdbc
            .sql(
                "update taxpayer_details set details_enc = ?, details_kid = ?, egn_enc = ?, egn_kid = ?, iban_enc = ?, iban_kid = ?, " +
                    "address_enc = ?, address_kid = ? where case_id = ?",
            ).params(resealed.flatMap { listOf(it.payload, it.keyId) } + caseId)
            .update()
        jdbc.sql("delete from case_history where case_id = ?").param(caseId).update()
    }
}

private val FIXED_CLOCK: Clock = Clock.fixed(Instant.parse("2026-12-09T10:00:00Z"), ZoneOffset.UTC)
