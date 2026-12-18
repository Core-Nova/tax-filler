package bg.taxfiller.conversation

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** AF14 with `firm.mail` off (the registry default): the settings routes are 404 and replies go out as before. */
class FirmMailFlagOffTest : ConversationTestBase() {
    @Test
    fun `the settings routes do not exist while the flag is off`() {
        val partner = partner(newFirm())
        get("mail-settings", partner).status shouldBe 404
        post("mail-settings/verify", partner, emptyMap<String, Any>()).status shouldBe 404
    }
}
