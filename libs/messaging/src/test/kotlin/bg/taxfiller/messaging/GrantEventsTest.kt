package bg.taxfiller.messaging

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.module.SimpleModule
import com.fasterxml.jackson.databind.node.ObjectNode
import com.fasterxml.jackson.databind.ser.std.ToStringSerializer
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** AX04: the grant events say who holds the grant, and an event written before `granteeKind` existed still reads. */
class GrantEventsTest {
    private val instants = SimpleModule().addSerializer(Instant::class.java, ToStringSerializer.instance)
    private val mapper: ObjectMapper = jacksonObjectMapper().registerModule(instants)
    private val at = Instant.parse("2027-01-10T08:00:00Z")

    private fun id(n: Int) = UUID.fromString("00000000-0000-0000-0000-00000000000$n")

    private fun created(kind: String?) =
        GrantCreated(id(1), at, id(2), id(3), id(4), listOf("case:read"), listOf(2026), listOf("BG"), at.plusSeconds(60), kind)

    private fun revoked(kind: String?) =
        GrantRevoked(id(1), at, id(2), id(3), id(4), GrantEndReason.EXPIRED, null, at.plusSeconds(60), kind)

    @Test
    fun `the grantee kind is written under its contract name with the contract's values`() {
        mapper.readTree(mapper.writeValueAsString(created(GranteeKinds.FIRM)))["granteeKind"].asText() shouldBe "firm"
        mapper.readTree(mapper.writeValueAsString(revoked(GranteeKinds.ACCOUNTANT)))["granteeKind"].asText() shouldBe "accountant"
    }

    @Test
    fun `an unknown kind is left out of the JSON, while revokedBy keeps its null`() {
        mapper.readTree(mapper.writeValueAsString(created(null))).has("granteeKind") shouldBe false
        val ended = mapper.readTree(mapper.writeValueAsString(revoked(null)))
        ended.has("granteeKind") shouldBe false
        ended["revokedBy"].isNull shouldBe true
    }

    @Test
    fun `the revoked-grant cache reads an event with the kind and one written before it existed`() {
        val cache = RevokedGrantCache(Clock.fixed(at, ZoneOffset.UTC))
        val withKind = mapper.writeValueAsString(revoked(GranteeKinds.FIRM).copy(grantId = id(5)))
        val old = mapper.readTree(mapper.writeValueAsString(revoked(GranteeKinds.ACCOUNTANT))) as ObjectNode
        old.remove("granteeKind")
        cache.recordEvent(withKind.toByteArray()) shouldBe true
        cache.recordEvent(old.toString().toByteArray()) shouldBe true
        cache.ids() shouldBe setOf(id(2).toString(), id(5).toString())
    }
}
