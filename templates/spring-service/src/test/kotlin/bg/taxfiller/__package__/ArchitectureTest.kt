package bg.taxfiller.__package__

import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import bg.taxfiller.testing.assertLayeredArchitecture
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertLayeredArchitecture("bg.taxfiller.__package__")
    }

    @Test
    fun `every endpoint declares what it needs`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.__package__")
    }
}
