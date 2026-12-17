package bg.taxfiller.engine

import bg.taxfiller.testing.assertDependsOnlyOnJurisdictionApi
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import bg.taxfiller.testing.assertLayeredArchitecture
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertLayeredArchitecture("bg.taxfiller.engine")
    }

    @Test
    fun `every endpoint declares its permission or why it needs none`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.engine")
    }

    @Test
    fun `the engine reaches countries only through the jurisdiction interfaces`() {
        assertDependsOnlyOnJurisdictionApi("bg.taxfiller.engine")
    }
}
