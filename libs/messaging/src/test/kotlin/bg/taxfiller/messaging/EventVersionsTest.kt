package bg.taxfiller.messaging

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.io.File

class EventVersionsTest {
    private val mapper = ObjectMapper()

    private fun json(bytes: ByteArray) = mapper.readTree(bytes)

    @Test
    fun `the table in the jar is the contract's table`() {
        val contract = File(System.getProperty("repo.root"), "contracts/events/versions.yaml").readText()
        EventVersions.CURRENT shouldBe EventVersions.parse(contract)
        EventVersions.current("user.deleted") shouldBe 1
        EventVersions.current("no.such.subject") shouldBe 1
    }

    @Test
    fun `stamping adds the current version to an object without one and leaves everything else alone`() {
        val stamped = EventVersions.stamp("user.deleted", """{"userId":"u-1"}""".toByteArray())
        json(stamped)["schemaVersion"].asInt() shouldBe 1
        json(stamped)["userId"].asText() shouldBe "u-1"
        val declared = """{"schemaVersion":3,"a":1}""".toByteArray()
        EventVersions.stamp("user.deleted", declared) shouldBe declared
        EventVersions.stamp("user.deleted", "[1,2]".toByteArray()).decodeToString() shouldBe "[1,2]"
        EventVersions.stamp("user.deleted", "not json".toByteArray()).decodeToString() shouldBe "not json"
    }

    @Test
    fun `a payload without a version is version 1`() {
        EventVersions.of("""{"a":1}""".toByteArray()) shouldBe 1
        EventVersions.of("""{"schemaVersion":2}""".toByteArray()) shouldBe 2
        EventVersions.of("nope".toByteArray()) shouldBe 1
    }

    @Test
    fun `upcasters chain from the payload's version and stop where no step is left`() {
        val upcasters =
            Upcasters(
                mapOf(
                    ("x.renamed" to 1) to EventUpcaster { it.apply { set<JsonNode>("userId", remove("user_id")) } },
                    ("x.renamed" to 2) to EventUpcaster { it.put("kind", "default") },
                ),
            )
        val out = json(upcasters.apply("x.renamed", """{"user_id":"u-1"}""".toByteArray()))
        out["schemaVersion"].asInt() shouldBe 3
        out["userId"].asText() shouldBe "u-1"
        out["kind"].asText() shouldBe "default"
        out.has("user_id") shouldBe false
        // already current, another subject, or not JSON: untouched
        val current = """{"schemaVersion":3,"userId":"u-1"}""".toByteArray()
        upcasters.apply("x.renamed", current) shouldBe current
        val other = """{"user_id":"u-1"}""".toByteArray()
        upcasters.apply("x.other", other) shouldBe other
    }
}
