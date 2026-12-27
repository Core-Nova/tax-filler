package bg.taxfiller.work

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import

/** TX14: with `firm.registrations` off (the default) the routes answer 404. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, WORK_ON, SWEEP_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class RegistrationFlagOffTest : WorkTestBase() {
    @Test
    fun `there are no registrations`() {
        val partner = partner(newFirm())
        get("registrations", partner).status shouldBe 404
        get("registration-types", partner).status shouldBe 404
        create("registrations", partner, mapOf("kind" to "freelancer", "clientId" to someone())).status shouldBe 404
    }
}
