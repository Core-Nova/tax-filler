package bg.taxfiller.conversation

import bg.taxfiller.conversation.model.RecordKinds
import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, "bg.taxfiller.conversation")
    }

    @Test
    fun `every endpoint declares what it needs`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.conversation")
    }

    @Test
    fun `every record type is known by the type its routes check`() {
        listOf("mailbox", "triage_item", "thread", "message").forEach { RecordKinds.ALL.of(it)?.type shouldBe it }
    }
}
