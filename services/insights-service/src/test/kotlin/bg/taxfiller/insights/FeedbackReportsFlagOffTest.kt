package bg.taxfiller.insights

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** AF43: with `firm.feedback` off (the default) the satisfaction reports answer 404 while the other reports still work. */
class FeedbackReportsFlagOffTest : InsightsTestBase() {
    @Test
    fun `the satisfaction reports are not there`() {
        val partner = partner(newFirm())
        read("reports/satisfaction-by-member", partner).status shouldBe 404
        read("reports/satisfaction-by-client", partner).status shouldBe 404
        read("reports/response-times", partner).status shouldBe 200
    }
}
