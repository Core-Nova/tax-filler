package bg.taxfiller.submission

import bg.taxfiller.testing.assertLayeredArchitecture
import org.junit.jupiter.api.Test

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertLayeredArchitecture("bg.taxfiller.submission")
    }
}
