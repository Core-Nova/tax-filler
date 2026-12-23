package bg.taxfiller.insights

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.get

/** AF36: with `firm.reports` off (the default) the new reports (and AF26 reply times) and the export are 404, the others still work. */
class FirmReportsFlagOffTest : InsightsTestBase() {
    @Test
    fun `the firm reports and the export are not there`() {
        val partner = partner(newFirm())
        val names = listOf("hours-billed", "revenue-by-client", "profitability", "reply-times")
        for (name in names) read("reports/$name", partner).status shouldBe 404
        mvc
            .get("/v1/reports/wip/export") { header("Authorization", "Bearer ${partner.token}") }
            .andReturn()
            .response.status shouldBe 404
        read("reports/wip", partner).status shouldBe 200
    }
}
