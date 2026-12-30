package bg.taxfiller.compliance

import bg.taxfiller.compliance.crypto.AesGcmFieldCipher
import bg.taxfiller.compliance.crypto.DevelopmentKeyProvider
import bg.taxfiller.compliance.crypto.KeyProvider
import bg.taxfiller.compliance.entity.SealedRow
import bg.taxfiller.compliance.model.SealedValue
import bg.taxfiller.compliance.repository.JdbcResealRepository
import bg.taxfiller.compliance.repository.ResealStore
import bg.taxfiller.compliance.service.FirmTransactions
import bg.taxfiller.compliance.service.SealedContentReseal
import bg.taxfiller.security.rotation.KeyRotationJob
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

/**
 * P07, field key rotation end to end on the service's database: an AML file with an owner written with the first key
 * (the development key the test application runs with) → a second key added and made active → the old values still open
 * and the file is still found by the owner's identifier → the re-seal job moves the values and the owners' indexes →
 * the first key removed → everything still opens and is found. The job is kept to the test's own firm.
 */
class KeyRotationTest : ComplianceTestBase() {
    @Autowired lateinit var transactions: FirmTransactions

    private val k1 = DevelopmentKeyProvider.DEV_KEY_ID
    private val k2Key: SecretKey = SecretKeySpec(ByteArray(32) { 7 }, "AES")
    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
    private val identifier = "0000000000"

    private class Ring(
        private val keys: Map<String, SecretKey>,
        override val activeKeyId: String,
    ) : KeyProvider {
        override fun key(keyId: String): SecretKey? = keys[keyId]

        override val keyIds: List<String> get() = listOf(activeKeyId) + (keys.keys - activeKeyId)
    }

    /** The job's store, kept to one firm: rows of other firms are never due and never counted. */
    private inner class OneFirm(
        private val firm: UUID,
        private val inner: ResealStore,
    ) : ResealStore by inner {
        override fun due(
            activeKeyId: String,
            after: SealedRow?,
            limit: Int,
        ): List<SealedRow> = inner.due(activeKeyId, after ?: SealedRow(firm, "", UUID(0L, 0L), "", ""), limit).filter { it.firmId == firm }

        override fun usage(): Map<String, Long> = this@KeyRotationTest.usage(firm)
    }

    @Test
    fun `old values stay readable and searchable while the job moves them, and need no old key afterwards`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val file = newFile(accountant, low)
        val owner =
            mapOf(
                "name" to "Примерен Собственик",
                "identifier" to identifier,
                "country" to "BG",
                "sharePercent" to "51.00",
                "control" to "shares",
            )
        addPart("aml-files/${file.id}/owners", accountant, file.ifMatch(), owner).status shouldBe 201
        val firmId = UUID.fromString(firm)
        usage(firmId) shouldBe mapOf(k1 to 1L)

        val both = AesGcmFieldCipher(Ring(mapOf(k1 to DevelopmentKeyProvider.key(k1)!!, "k2" to k2Key), "k2"))
        ownerIdentifier(firm, both) shouldBe identifier
        found(firm, both.indexes(identifier)) shouldBe 1

        val job =
            KeyRotationJob(
                "compliance-service",
                listOf(SealedContentReseal(OneFirm(firmId, JdbcResealRepository(jdbc)), both, transactions, json)),
                "k2",
                batch = 1,
            )
        job.report().single().oldRows shouldBe 1
        job.resealAll() shouldBe 1
        job.resealAll() shouldBe 0
        job.report().single().oldRows shouldBe 0

        val only2 = AesGcmFieldCipher(Ring(mapOf("k2" to k2Key), "k2"))
        ownerIdentifier(firm, only2) shouldBe identifier
        found(firm, listOf(only2.index(identifier))) shouldBe 1
        found(firm, listOf(only2.index("примерен собственик"))) shouldBe 1
    }

    @Test
    fun `a sealed review round moves to the new key with the file`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val file = newFile(preparer, low)
        val path = "aml-files/${file.id}"
        val submitted = move(path, preparer, completeChecks(file, preparer).ifMatch(), "submitted")
        move(path, reviewer, move(path, reviewer, submitted.ifMatch(), "approved").ifMatch(), "rereview").status shouldBe 200
        val firmId = UUID.fromString(firm)
        usage(firmId) shouldBe mapOf(k1 to 2L)
        val both = AesGcmFieldCipher(Ring(mapOf(k1 to DevelopmentKeyProvider.key(k1)!!, "k2" to k2Key), "k2"))
        val source = SealedContentReseal(OneFirm(firmId, JdbcResealRepository(jdbc)), both, transactions, json)
        KeyRotationJob("compliance-service", listOf(source), "k2", batch = 10).resealAll() shouldBe 2
        usage(firmId) shouldBe mapOf("k2" to 2L)
    }

    @Test
    fun `a value that no configured key opens is counted and left as it is`() {
        val firm = newFirm()
        newFile(accountant(firm), low)
        val firmId = UUID.fromString(firm)
        val foreign = AesGcmFieldCipher(Ring(mapOf("k2" to k2Key), "k2"))
        val job =
            KeyRotationJob(
                "compliance-service",
                listOf(SealedContentReseal(OneFirm(firmId, JdbcResealRepository(jdbc)), foreign, transactions, json)),
                "k2",
                batch = 10,
            )

        job.tick().single().unreadable shouldBe 1
        usage(firmId) shouldBe mapOf(k1 to 1L)
    }

    private fun usage(firm: UUID): Map<String, Long> =
        inFirm(firm.toString()) {
            jdbc
                .sql("select key_id, count(*) as n from sealed_content group by key_id")
                .query { rs, _ -> rs.getString("key_id") to rs.getLong("n") }
                .list()
                .toMap()
        }

    private fun ownerIdentifier(
        firm: String,
        cipher: AesGcmFieldCipher,
    ): String {
        val row =
            inFirm(firm) {
                jdbc
                    .sql("select firm_id, record_type, record_id, key_id, payload from sealed_content")
                    .query { rs, _ ->
                        SealedRow(
                            rs.getObject("firm_id", UUID::class.java),
                            rs.getString("record_type"),
                            rs.getObject("record_id", UUID::class.java),
                            rs.getString("key_id"),
                            rs.getString("payload"),
                        )
                    }.single()
            }
        val opened = json.readTree(cipher.open(SealedValue(row.keyId, row.payload), "${row.firmId}|${row.recordType}|${row.recordId}"))
        return opened.path("owners")[0].path("identifier").asText()
    }

    private fun found(
        firm: String,
        indexes: List<String>,
    ): Int =
        inFirm(firm) {
            jdbc
                .sql("select count(*) from aml_file where jsonb_exists_any(data -> 'ownerIndex', string_to_array(cast(? as text), ','))")
                .param(indexes.joinToString(","))
                .query(Int::class.java)
                .single()
        }
}
