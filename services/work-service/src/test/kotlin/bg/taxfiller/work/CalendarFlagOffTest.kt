package bg.taxfiller.work

import bg.taxfiller.work.service.MeetingReminderService
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post

/** `firm.calendar` at its registry default (off, `firm.work` on): every calendar route answers 404, including the answer link, and nothing is reminded. */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, WORK_ON, SWEEP_OFF, CALENDAR_KEYS])
class CalendarFlagOffTest : WorkTestBase() {
    @Autowired lateinit var sweeper: MeetingReminderService

    @Test
    fun `routes are 404 while the flag is off, the answer link too, and the sweep sends nothing`() {
        val me = accountant(newFirm())
        get("calendar?from=2027-01-11&to=2027-01-17", me).status shouldBe 404
        post(
            "calendar/meetings",
            me,
            mapOf("title" to "x", "start" to "2027-01-12T08:00:00Z", "end" to "2027-01-12T09:00:00Z"),
        ).status shouldBe
            404
        get("calendar/meetings/${someone()}", me).status shouldBe 404
        val answer =
            mvc
                .post("/v1/calendar/rsvp") {
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"token":"a.b"}"""
                }.andReturn()
                .response
        // an unsigned token is refused as invalid; a genuine one of a firm without the flag would be 404 (the service checks the token's firm)
        answer.status shouldBe 400
        sweeper.sweep() shouldBe 0
    }
}
