package bg.taxfiller.__package__

import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, "bg.taxfiller.__package__")
    }

    @Test
    fun `every endpoint declares what it needs`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.__package__")
    }
}
