package bg.taxfiller.notification

import bg.taxfiller.testing.ServiceType
import bg.taxfiller.testing.assertArchitecture
import org.junit.jupiter.api.Test

/** Code guideline 1: controller -> service -> repository (AX11 added the first layered code beyond e-mail). */
class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertArchitecture(ServiceType.REST_SERVICE, "bg.taxfiller.notification")
    }
}
