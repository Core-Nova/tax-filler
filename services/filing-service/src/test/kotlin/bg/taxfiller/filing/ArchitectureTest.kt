package bg.taxfiller.filing

import bg.taxfiller.testing.assertDependsOnlyOnJurisdictionApi
import bg.taxfiller.testing.assertLayeredArchitecture
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertLayeredArchitecture("bg.taxfiller.filing")
    }

    @Test
    fun `country rules come through the jurisdiction API only, never from an adapter (CY11)`() {
        assertDependsOnlyOnJurisdictionApi("bg.taxfiller.filing")
    }
}
