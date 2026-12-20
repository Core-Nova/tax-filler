package bg.taxfiller.filing

import bg.taxfiller.filing.config.DraftPurgeJob
import bg.taxfiller.filing.event.DraftEventRecorder
import bg.taxfiller.filing.model.DraftPurgeSettings
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.DraftPurgeRepository
import bg.taxfiller.filing.service.DraftPurgeService
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.transaction.PlatformTransactionManager
import java.sql.Timestamp
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * V17: an own unfinished return unchanged for the period is warned about once (`case.draft_expiring` in the outbox), then
 * deleted with `case.deleted`; a change cancels the warning; filed, prepared and workspace returns are never touched; the
 * flag decides whether the job runs. Each run has its own clock in the year 2000 and the test's returns are dated back to
 * 1999, so the returns other tests keep in the shared schema (changed "in the future" for this clock) are never touched.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class DraftPurgeTest : DocumentsTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = registerDatabase(registry)
    }

    @Autowired lateinit var drafts: DraftPurgeRepository

    @Autowired lateinit var events: DraftEventRecorder

    @Autowired lateinit var transactions: PlatformTransactionManager

    private val start: Instant = Instant.parse("2000-06-01T09:00:00Z")

    /** Last change of the test's returns: 335 days before [start], so the warning (365 - 30 days) is due from [start] on. */
    private val lastChange: Instant = start.minus(Duration.ofDays(335))

    private val settings = DraftPurgeSettings(periodDays = 365, warningDays = 30)

    private fun service(at: Instant) = DraftPurgeService(drafts, events, transactions, FakeClock(at), settings)

    private fun days(n: Long): Instant = start.plus(Duration.ofDays(n))

    private fun staleCase(status: String = "in_progress"): TaxCase {
        val case = newCase(user())
        jdbc
            .sql("update tax_case set status = ?, updated_at = ? where id = ?")
            .params(status, Timestamp.from(lastChange), case.id)
            .update()
        return case
    }

    private fun exists(case: TaxCase): Boolean =
        jdbc
            .sql("select count(*) from tax_case where id = ?")
            .param(case.id)
            .query(Int::class.java)
            .single() == 1

    private fun outbox(
        subject: String,
        case: TaxCase,
    ): List<String> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload->>'caseId' = ?")
            .params(subject, case.id.toString())
            .query(String::class.java)
            .list()

    private fun warnings(case: TaxCase): Int =
        jdbc
            .sql("select count(*) from draft_warning where case_id = ?")
            .param(case.id)
            .query(Int::class.java)
            .single()

    @Test
    fun `an unchanged own draft is warned about once, kept until the day named, then deleted with case deleted`() {
        val case = staleCase()
        service(start.minus(Duration.ofDays(1))).run()
        outbox("case.draft_expiring", case).shouldBeEmpty()

        service(start).run()
        service(days(1)).run()
        val warning = outbox("case.draft_expiring", case).single()
        // jsonb text puts a space after each colon
        warning shouldContain "\"deleteOn\": \"2000-07-01\""
        warning shouldContain case.taxpayerId.toString()
        warning shouldNotContain "@"
        service(days(29)).run()
        exists(case) shouldBe true

        service(days(30)).run()
        exists(case) shouldBe false
        outbox("case.deleted", case) shouldHaveSize 1
        service(days(31)).run()
        outbox("case.deleted", case) shouldHaveSize 1
    }

    @Test
    fun `a change after the warning cancels it, and the draft is kept`() {
        val case = staleCase()
        service(start).run()
        warnings(case) shouldBe 1
        jdbc.sql("update tax_case set updated_at = ? where id = ?").params(Timestamp.from(days(5)), case.id).update()
        service(days(31)).run()
        exists(case) shouldBe true
        warnings(case) shouldBe 0
    }

    @Test
    fun `filed, prepared and workspace returns are never warned about or deleted`() {
        val filed = staleCase("filed")
        val prepared = staleCase("prepared")
        val workspace = staleCase()
        jdbc.sql("update tax_case set workspace_id = ? where id = ?").params(UUID.randomUUID(), workspace.id).update()
        service(start).run()
        service(days(400)).run()
        listOf(filed, prepared, workspace).forEach {
            exists(it) shouldBe true
            outbox("case.draft_expiring", it).shouldBeEmpty()
        }
    }

    @Test
    fun `a draft taken into a workspace after the warning is not deleted`() {
        val case = staleCase()
        service(start).run()
        jdbc.sql("update tax_case set workspace_id = ? where id = ?").params(UUID.randomUUID(), case.id).update()
        service(days(40)).run()
        exists(case) shouldBe true
        warnings(case) shouldBe 0
    }

    @Test
    fun `the job does nothing while the flag is off`() {
        val case = staleCase()
        val off =
            object : FeatureFlags {
                override fun enabled(
                    key: String,
                    subject: String?,
                ) = false
            }
        val on =
            object : FeatureFlags {
                override fun enabled(
                    key: String,
                    subject: String?,
                ) = key == FeatureFlags.DRAFT_PURGE
            }
        DraftPurgeJob(service(start), off).tick()
        warnings(case) shouldBe 0
        DraftPurgeJob(service(start), on).tick()
        warnings(case) shouldNotBe 0
    }

    @Test
    fun `settings refuse a warning as long as the period and a status that is filed`() {
        shouldThrow<IllegalArgumentException> { DraftPurgeSettings(periodDays = 30, warningDays = 30) }
        shouldThrow<IllegalArgumentException> { DraftPurgeSettings(statuses = listOf("filed")) }
        settings.deleteAfter(start, start.minus(Duration.ofDays(500))) shouldBe days(30)
        settings.deleteAfter(start, start.minus(Duration.ofDays(330))) shouldBe days(35)
    }
}
