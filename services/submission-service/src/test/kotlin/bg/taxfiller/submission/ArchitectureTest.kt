package bg.taxfiller.submission

import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import bg.taxfiller.testing.assertDependsOnlyOnJurisdictionApi
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, "bg.taxfiller.submission")
    }

    @Test
    fun `the service uses the jurisdiction interfaces only, never an adapter's classes`() {
        assertDependsOnlyOnJurisdictionApi("bg.taxfiller.submission")
    }
}
