package bg.taxfiller.notification

import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import org.junit.jupiter.api.Test

/** PV06: every endpoint declares a catalogue permission or why it needs none. */
class EndpointAccessTest {
    @Test
    fun `every endpoint declares its permission or why it needs none`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.notification")
    }
}
