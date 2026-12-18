package bg.taxfiller.conversation

import bg.taxfiller.conversation.crypto.AesGcmBodyCipher
import bg.taxfiller.conversation.crypto.BodyCipherException
import bg.taxfiller.conversation.crypto.DevelopmentKeyProvider
import bg.taxfiller.conversation.crypto.KeyProvider
import bg.taxfiller.conversation.entity.SealedRow
import bg.taxfiller.conversation.model.SealedValue
import bg.taxfiller.conversation.repository.JdbcResealRepository
import bg.taxfiller.conversation.repository.ResealStore
import bg.taxfiller.conversation.service.FirmTransactions
import bg.taxfiller.conversation.service.SealedContentReseal
import bg.taxfiller.security.rotation.KeyRotationJob
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec

/**
 * P07, body key rotation end to end on the service's database: values written with the first key (the development key
 * the test application runs with) → a second key added and made active → old values still open and still found →
 * the re-seal job moves them and their keyed indexes → the first key removed → everything still opens and is found.
 * The job is limited to the test's own firm, so other tests' rows on the shared database are never touched.
 */
class KeyRotationTest : ConversationTestBase() {
    @Autowired lateinit var transactions: FirmTransactions

    private val k1 = DevelopmentKeyProvider.DEV_KEY_ID
    private val k2Key: SecretKey = SecretKeySpec(ByteArray(32) { 7 }, "AES")

    /** A key ring as an operator would configure it, from the keys of this test. */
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
        val (_, token) = newMailbox(partner(firm))
        val sender = "rotation-${someone().take(8)}@example.test"
        val subject = "Rotation subject ${someone().take(8)}"
        inbound(token, mail(extra = mapOf("from" to sender, "subject" to subject, "text" to "Example rotation body"))).status shouldBe 202
        val firmId = UUID.fromString(firm)
        usage(firmId) shouldBe mapOf(k1 to 3L)

        val dev = DevelopmentKeyProvider.key(k1)!!
        val both = AesGcmBodyCipher(Ring(mapOf(k1 to dev, "k2" to k2Key), "k2"))
        opened(firm, both).values.map { it.path("body").asText() } shouldContain "Example rotation body"
        found(firm, "triage_item", both.indexes(sender.lowercase())) shouldBe 1
        found(firm, "thread", both.indexes(subject.lowercase())) shouldBe 1

        val job =
            KeyRotationJob(
                "conversation-service",
                listOf(SealedContentReseal(OneFirm(firmId, JdbcResealRepository(jdbc)), both, transactions, json)),
                "k2",
                batch = 2,
            )
        job.report().single().oldRows shouldBe 3
        job.resealAll() shouldBe 3
        job.resealAll() shouldBe 0
        job.report().single().oldRows shouldBe 0
        usage(firmId) shouldBe mapOf("k2" to 3L)

        val only2 = AesGcmBodyCipher(Ring(mapOf("k2" to k2Key), "k2"))
        opened(firm, only2).size shouldBe 3
        found(firm, "triage_item", listOf(only2.index(sender.lowercase()))) shouldBe 1
        found(firm, "thread", listOf(only2.index(subject.lowercase()))) shouldBe 1
        val stale = sealedRows(firm).first()
        shouldThrow<BodyCipherException> {
            AesGcmBodyCipher(
                DevelopmentKeyProvider,
            ).open(SealedValue(stale.keyId, stale.payload), binding(stale))
        }
    }

    @Test
    fun `a value that no configured key opens is counted and left as it is`() {
        val firm = newFirm()
        val (_, token) = newMailbox(partner(firm))
        inbound(token, mail()).status shouldBe 202
        val firmId = UUID.fromString(firm)
        val foreign = AesGcmBodyCipher(Ring(mapOf("k3" to SecretKeySpec(ByteArray(32) { 3 }, "AES"), "k2" to k2Key), "k2"))
        val job =
            KeyRotationJob(
                "conversation-service",
                listOf(SealedContentReseal(OneFirm(firmId, JdbcResealRepository(jdbc)), foreign, transactions, json)),
                "k2",
                batch = 10,
            )

        val tick = job.tick().single()

        tick.unreadable shouldBe 3
        tick.resealed shouldBe 0
        usage(firmId) shouldBe mapOf(k1 to 3L)
        sealedRows(firm).first().payload shouldNotBe ""
    }

    private fun usage(firm: UUID): Map<String, Long> =
        inFirm(firm.toString()) {
            jdbc
                .sql("select key_id, count(*) as n from sealed_content group by key_id")
                .query { rs, _ -> rs.getString("key_id") to rs.getLong("n") }
                .list()
                .toMap()
        }

    private fun sealedRows(firm: String): List<SealedRow> =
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
                }.list()
        }

    private fun opened(
        firm: String,
        cipher: AesGcmBodyCipher,
    ) = sealedRows(firm).associate { it.recordId to json.readTree(cipher.open(SealedValue(it.keyId, it.payload), binding(it))) }

    private fun binding(row: SealedRow) = "${row.firmId}|${row.recordType}|${row.recordId}"

    private fun found(
        firm: String,
        table: String,
        indexes: List<String>,
    ): Int =
        inFirm(firm) {
            jdbc
                .sql("select count(*) from $table where label in (:indexes)")
                .param("indexes", indexes)
                .query(Int::class.java)
                .single()
        }
}
