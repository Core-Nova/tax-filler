package bg.taxfiller.notification

import bg.taxfiller.testing.assertLayeredArchitecture
import org.junit.jupiter.api.Test

/** Code guideline 1: controller -> service -> repository (AX11 added the first layered code beyond e-mail). */
class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertLayeredArchitecture("bg.taxfiller.notification")
    }
}
