package bg.taxfiller.accounting

import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, "bg.taxfiller.accounting")
    }

    @Test
    fun `every endpoint declares what it needs`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.accounting")
    }
}
