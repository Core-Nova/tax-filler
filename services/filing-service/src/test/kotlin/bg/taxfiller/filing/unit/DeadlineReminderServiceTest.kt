package bg.taxfiller.filing.unit

import bg.taxfiller.filing.client.EmailRequester
import bg.taxfiller.filing.config.ReminderProperties
import bg.taxfiller.filing.entity.TaxpayerDetailsRow
import bg.taxfiller.filing.model.DeadlineSource
import bg.taxfiller.filing.model.DeadlineUnavailableException
import bg.taxfiller.filing.model.OpenCase
import bg.taxfiller.filing.repository.ReminderRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.filing.service.DeadlineReminderService
import bg.taxfiller.messaging.EmailRequested
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** Which reminder goes out when: the nearest offset reached, once, inside the window, nothing after the deadline. */
class DeadlineReminderServiceTest {
    private val repository = mock(ReminderRepository::class.java)
    private val details = mock(TaxpayerDetailsRepository::class.java)
    private val sent = mutableListOf<EmailRequested>()
    private var accept = true
    private val requester =
        object : EmailRequester {
            override fun request(command: EmailRequested): Boolean {
                sent.add(command)
                return accept
            }
        }
    private var deadline: LocalDate? = LocalDate.parse("2027-04-30")
    private var unavailable = false
    private val deadlines =
        object : DeadlineSource {
            override fun filingDeadline(taxYear: Int): LocalDate? {
                if (unavailable) throw DeadlineUnavailableException("engine_down")
                return deadline
            }
        }
    private val case = OpenCase(UUID.randomUUID(), UUID.randomUUID(), 2026)

    private fun service(
        at: String,
        props: ReminderProperties = ReminderProperties(enabled = true, deadlineEnabled = true),
    ) = DeadlineReminderService(repository, details, requester, deadlines, props, Clock.fixed(Instant.parse(at), ZoneOffset.UTC))

    private val marker = LocalDate.parse("2027-04-30").atStartOfDay().toInstant(ZoneOffset.UTC)

    private fun open(kind: String = "deadline_30d") {
        `when`(repository.openTaxYears()).thenReturn(listOf(2026))
        `when`(repository.openCasesUnclaimed(2026, kind, marker, 200)).thenReturn(listOf(case))
        `when`(repository.claimForActivity(case.caseId, kind, marker)).thenReturn(true)
        `when`(details.find(case.caseId)).thenReturn(row("owner@example.test"))
    }

    private fun row(email: String?) =
        TaxpayerDetailsRow(case.caseId, null, null, null, null, null, null, null, email, emptyMap(), UUID.randomUUID())

    @Test
    fun `nothing is sent when reminders or the deadline reminder are off`() {
        service("2027-04-10T10:00:00Z", ReminderProperties(enabled = false, deadlineEnabled = true)).sweepDeadlines() shouldBe 0
        service("2027-04-10T10:00:00Z", ReminderProperties(enabled = true, deadlineEnabled = false)).sweepDeadlines() shouldBe 0
        verify(repository, never()).openTaxYears()
    }

    @Test
    fun `nothing is sent outside the Sofia hour window`() {
        // 04:00 UTC is 07:00 in Sofia in April (before 08), 17:30 UTC is 20:30 (from 20 on)
        service("2027-04-10T04:00:00Z").sweepDeadlines() shouldBe 0
        service("2027-04-10T17:30:00Z").sweepDeadlines() shouldBe 0
        verify(repository, never()).openTaxYears()
    }

    @Test
    fun `thirty days out sends the thirty day reminder with the date and a link and no tax data`() {
        open()
        service("2027-04-10T10:00:00Z").sweepDeadlines() shouldBe 1
        val mail = sent.single()
        mail.template shouldBe "deadline_reminder"
        mail.reason shouldBe "return.deadline_30d"
        mail.messageId shouldBe "deadline-30d-${case.caseId}-2027-04-30"
        mail.params["date"] shouldBe "2027-04-30"
        mail.params["link"] shouldBe "http://localhost:8082/return"
        mail.recipient.userId shouldBe case.taxpayerId
    }

    @Test
    fun `the nearest offset already reached is the one sent`() {
        open("deadline_1d")
        service("2027-04-29T10:00:00Z").sweepDeadlines() shouldBe 1
        sent.single().reason shouldBe "return.deadline_1d"
    }

    @Test
    fun `before the first offset nothing is sent and after the deadline nothing is sent`() {
        service("2027-03-20T10:00:00Z").sweepDeadlines() shouldBe 0
        service("2027-05-01T10:00:00Z").sweepDeadlines() shouldBe 0
        verify(repository, never()).openCasesUnclaimed(2026, "deadline_30d", marker, 200)
    }

    @Test
    fun `the deadline day itself still sends`() {
        open("deadline_1d")
        service("2027-04-30T10:00:00Z").sweepDeadlines() shouldBe 1
    }

    @Test
    fun `a year without a deadline or with the engine away sends nothing`() {
        `when`(repository.openTaxYears()).thenReturn(listOf(2026))
        deadline = null
        service("2027-04-10T10:00:00Z").sweepDeadlines() shouldBe 0
        deadline = LocalDate.parse("2027-04-30")
        unavailable = true
        service("2027-04-10T10:00:00Z").sweepDeadlines() shouldBe 0
    }

    @Test
    fun `a case without an e-mail address, or already claimed, is skipped`() {
        open()
        `when`(details.find(case.caseId)).thenReturn(row("   "))
        service("2027-04-10T10:00:00Z").sweepDeadlines() shouldBe 0
        `when`(details.find(case.caseId)).thenReturn(null)
        service("2027-04-10T10:00:00Z").sweepDeadlines() shouldBe 0
        `when`(details.find(case.caseId)).thenReturn(row("owner@example.test"))
        `when`(repository.claimForActivity(case.caseId, "deadline_30d", marker)).thenReturn(false)
        service("2027-04-10T10:00:00Z").sweepDeadlines() shouldBe 0
        sent.size shouldBe 0
    }

    @Test
    fun `a request that fails releases its claim and does not count`() {
        open()
        accept = false
        service("2027-04-10T10:00:00Z").sweepDeadlines() shouldBe 0
        verify(repository).release(case.caseId, "deadline_30d")
    }

    @Test
    fun `custom offsets are sorted and the locale and base url are used`() {
        open("deadline_14d")
        val props =
            ReminderProperties(
                enabled = true,
                deadlineEnabled = true,
                deadlineOffsetsDays = listOf(14, 3),
                locale = "en",
                publicBaseUrl = "https://app.example.test",
            )
        service("2027-04-20T10:00:00Z", props).sweepDeadlines() shouldBe 1
        sent.single().locale shouldBe "en"
        sent.single().params["link"] shouldBe "https://app.example.test/return"
    }
}
