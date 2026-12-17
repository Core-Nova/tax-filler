package bg.taxfiller.submission

import bg.taxfiller.testing.assertDependsOnlyOnJurisdictionApi
import bg.taxfiller.testing.assertLayeredArchitecture
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertLayeredArchitecture("bg.taxfiller.submission")
    }

    @Test
    fun `the service uses the jurisdiction interfaces only, never an adapter's classes`() {
        assertDependsOnlyOnJurisdictionApi("bg.taxfiller.submission")
    }
}
