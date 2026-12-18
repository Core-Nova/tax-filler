package bg.taxfiller.practice

import bg.taxfiller.practice.model.RecordKinds
import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, "bg.taxfiller.practice")
    }

    @Test
    fun `every endpoint declares what it needs`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.practice")
    }

    @Test
    fun `every record type is known by the type its routes check`() {
        listOf("client", "entity", "contact", "fact", "assignment", "service", "engagement", "proposal").forEach {
            RecordKinds.ALL.of(it)?.type shouldBe
                it
        }
    }
}
