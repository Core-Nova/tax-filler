package bg.taxfiller.practice

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.get

/** AF27: with `firm.portal_branding` off (the default) the member routes and the tokenless read are 404. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, "taxfiller.practice.flags.enabled=firm.practice", ESIGN_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class BrandingFlagOffTest : PracticeTestBase() {
    @Test
    fun `nothing of the branding is served`() {
        val firm = newFirm()
        val partner = partner(firm)
        get("firm-branding", partner).status shouldBe 404
        read(mvc.get("/v1/public/branding/$firm").andReturn().response).status shouldBe 404
    }
}
