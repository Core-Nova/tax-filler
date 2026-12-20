package bg.taxfiller.messaging

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.module.SimpleModule
import com.fasterxml.jackson.databind.ser.std.ToStringSerializer
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class NotifyRequestedTest {
    private val instants = SimpleModule().addSerializer(Instant::class.java, ToStringSerializer.instance)
    private val mapper: ObjectMapper = jacksonObjectMapper().registerModule(instants)

    private fun command(audience: String? = null) =
        NotifyRequested(
            UUID.fromString("00000000-0000-0000-0000-000000000001"),
            Instant.parse("2026-01-01T00:00:00Z"),
            UUID.fromString("00000000-0000-0000-0000-000000000002"),
            null,
            "work.meeting.reminder",
            listOf("a-1"),
            mapOf("meetingId" to "m-1"),
            audience,
        )

    @Test
    fun `an undeclared audience is left out of the JSON and reads back as null`() {
        val node = mapper.readTree(mapper.writeValueAsString(command()))
        node.has("recipientAudience") shouldBe false
        mapper.readTree(mapper.writeValueAsString(command()))["actorId"].isNull shouldBe true
    }

    @Test
    fun `a declared audience is written under its contract name`() {
        mapper.readTree(mapper.writeValueAsString(command(RecipientAudience.CONTACT)))["recipientAudience"].asText() shouldBe "contact"
        RecipientAudience.MEMBER shouldBe "member"
    }

    @Test
    fun `a command built the old way compiles and has no audience`() {
        command().recipientAudience shouldBe null
    }
}
