package bg.taxfiller.audit

import bg.taxfiller.audit.mapper.AccessCursorCodec
import bg.taxfiller.audit.mapper.DecisionEventMapper
import bg.taxfiller.audit.mapper.ParsedDecision
import bg.taxfiller.audit.model.AccessCursor
import bg.taxfiller.audit.repository.DecisionPurger
import bg.taxfiller.audit.repository.ErasedSubjectWriter
import bg.taxfiller.audit.service.HashChain
import bg.taxfiller.audit.service.RetentionService
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.security.authz.DecisionRecords
import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, "bg.taxfiller.audit")
    }

    @Test
    fun `every endpoint declares what it needs`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.audit")
    }
}

class HashChainTest {
    private val base = record(someone())

    @Test
    fun `the hash is sha256 over the previous hash and the canonical json`() {
        val expected =
            java.security.MessageDigest
                .getInstance("SHA-256")
                .digest((HashChain.GENESIS + DecisionRecords.canonicalJson(base)).toByteArray())
                .joinToString("") { "%02x".format(it) }
        HashChain.hash(HashChain.GENESIS, base) shouldBe expected
        HashChain.GENESIS.length shouldBe 64
    }

    @Test
    fun `a record without owner hashes exactly as before the field existed`() {
        // a record from before the optional fields existed had none of their keys
        val legacy = legacyJson()
        legacy.contains("\"owner\":") shouldBe false
        val expected =
            java.security.MessageDigest
                .getInstance("SHA-256")
                .digest((HashChain.GENESIS + legacy).toByteArray())
                .joinToString("") { "%02x".format(it) }
        HashChain.hash(HashChain.GENESIS, base) shouldBe expected
        HashChain.hash(HashChain.GENESIS, base.copy(owner = someone())) shouldNotBe expected
    }

    @Test
    fun `AX11 a record without firmId hashes exactly as before the field existed`() {
        val legacy = legacyJson()
        legacy.contains("\"firmId\":") shouldBe false
        val expected =
            java.security.MessageDigest
                .getInstance("SHA-256")
                .digest((HashChain.GENESIS + legacy).toByteArray())
                .joinToString("") { "%02x".format(it) }
        HashChain.hash(HashChain.GENESIS, base) shouldBe expected
        HashChain.hash(HashChain.GENESIS, base.copy(firmId = someone())) shouldNotBe expected
    }

    @Test
    fun `AF28 a record without clientId hashes exactly as before the field existed`() {
        val legacy = legacyJson()
        legacy.contains("\"clientId\":") shouldBe false
        val expected =
            java.security.MessageDigest
                .getInstance("SHA-256")
                .digest((HashChain.GENESIS + legacy).toByteArray())
                .joinToString("") { "%02x".format(it) }
        HashChain.hash(HashChain.GENESIS, base) shouldBe expected
        HashChain.hash(HashChain.GENESIS, base.copy(clientId = someone())) shouldNotBe expected
    }

    /** The JSON a producer made before `owner`, `firmId` and `clientId` existed: none of their keys. */
    private fun legacyJson(): String =
        listOf("owner", "firmId", "clientId").fold(DecisionRecords.toJson(base)) { json, key -> json.replace("\"$key\":null,", "") }

    @Test
    fun `any field or the previous hash changes the hash`() {
        val h = HashChain.hash(HashChain.GENESIS, base)
        HashChain.hash(HashChain.GENESIS, base.copy(result = "deny")) shouldNotBe h
        HashChain.hash(HashChain.GENESIS, base.copy(actor = someone())) shouldNotBe h
        HashChain.hash("1".repeat(64), base) shouldNotBe h
    }
}

class DecisionEventMapperTest {
    private val mapper = DecisionEventMapper(jacksonObjectMapper())
    private val sample = record(someone(), actor = someone())
    private val firmSample = sample.copy(firmId = someone())

    private fun parse(text: String) = mapper.parse(text.toByteArray())

    @Test
    fun `a record round-trips and the canonical json is unchanged`() {
        val parsed = parse(DecisionRecords.toJson(sample))
        parsed.shouldBeInstanceOf<ParsedDecision.Valid>()
        parsed.record shouldBe sample
    }

    @Test
    fun `AX11 a firm record round-trips, and a firmId that is not a UUID is dropped`() {
        (parse(DecisionRecords.toJson(firmSample)) as ParsedDecision.Valid).record shouldBe firmSample
        val typed = DecisionRecords.toJson(firmSample).replace(firmSample.firmId!!, "Firm Ltd")
        (parse(typed) as ParsedDecision.Valid).record.firmId shouldBe null
    }

    @Test
    fun `unknown fields are ignored (tolerant reader)`() {
        val json = DecisionRecords.toJson(sample).removeSuffix("}") + ""","futureField":{"x":1}}"""
        (parse(json) as ParsedDecision.Valid).record shouldBe sample
    }

    @Test
    fun `the time is normalised to milliseconds UTC`() {
        val json = DecisionRecords.toJson(sample).replace(sample.time, "2026-11-29T11:00:00+02:00")
        (parse(json) as ParsedDecision.Valid).record.time shouldBe "2026-11-29T09:00:00.000Z"
    }

    @Test
    fun `a newer schema version is read like the known one, with unknown fields ignored`() {
        val payload = FutureEvents.newer("audit.decision.v1", DecisionRecords.toJson(sample))
        String(payload).contains("\"schemaVersion\":2") shouldBe true
        (mapper.parse(payload) as ParsedDecision.Valid).record shouldBe sample
    }

    @Test
    fun `a schema version below 1, a missing field or garbage is rejected with a reason`() {
        val json = DecisionRecords.toJson(sample)
        (parse(json.replace("\"schemaVersion\":1", "\"schemaVersion\":0")) as ParsedDecision.Rejected).reason shouldBe
            "unsupported_schema_version"
        (parse(json.replace("\"schemaVersion\":1,", "")) as ParsedDecision.Rejected).reason shouldBe "unsupported_schema_version"
        (parse(json.replace("\"subject\":\"${sample.subject}\",", "")) as ParsedDecision.Rejected).reason shouldBe "missing_subject"
        (parse(json.replace("\"result\":\"allow\"", "\"result\":\"maybe\"")) as ParsedDecision.Rejected).reason shouldBe "invalid_result"
        (parse(json.replace(sample.decisionId, "not-a-uuid")) as ParsedDecision.Rejected).reason shouldBe "invalid_decision_id"
        (parse("not json") as ParsedDecision.Rejected).reason shouldBe "malformed_json"
        (parse("[1]") as ParsedDecision.Rejected).reason shouldBe "malformed_json"
    }
}

class AccessCursorCodecTest {
    @Test
    fun `a cursor round-trips and anything else is refused`() {
        val cursor = AccessCursor(Instant.parse("2026-11-29T09:00:00.123Z"), someone())
        AccessCursorCodec.decode(AccessCursorCodec.encode(cursor)) shouldBe cursor
        AccessCursorCodec.decode("%%%") shouldBe null
        AccessCursorCodec.decode("bm90LWEtY3Vyc29y") shouldBe null
        AccessCursorCodec.decode("x".repeat(500)) shouldBe null
    }
}

class RetentionServiceTest {
    private val none =
        object : DecisionPurger, ErasedSubjectWriter {
            var cutoff: LocalDate? = null

            override fun purgeBefore(cutoff: LocalDate): Long {
                this.cutoff = cutoff
                return 0
            }

            override fun markErased(
                userId: String,
                erasedAt: Instant,
            ) = true

            override fun purgeErasedBefore(cutoff: Instant) = 0
        }

    @Test
    fun `the current year and the five before it are kept`() {
        val clock = MutableClock(Instant.parse("2026-11-29T10:00:00Z"))
        val service = RetentionService(none, none, clock, 5)
        service.cutoff() shouldBe LocalDate.of(2021, 1, 1)
        service.purge().cutoff shouldBe LocalDate.of(2021, 1, 1)
        none.cutoff shouldBe LocalDate.of(2021, 1, 1)
        RetentionService(none, none, clock, 7).cutoff() shouldBe LocalDate.of(2019, 1, 1)
    }

    @Test
    fun `fewer than five years is refused at start`() {
        shouldThrow<IllegalArgumentException> { RetentionService(none, none, MutableClock(), 4) }
    }
}
