package bg.taxfiller.work.unit

import bg.taxfiller.work.entity.RecordRow
import bg.taxfiller.work.entity.RecurringJobRow
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.DeadlineSource
import bg.taxfiller.work.model.EngagementSubject
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.KnownEngagement
import bg.taxfiller.work.model.RecordKind
import bg.taxfiller.work.model.RuleDeadline
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.EngagementProjection
import bg.taxfiller.work.repository.RecurringWorkStore
import bg.taxfiller.work.service.ChecklistService
import bg.taxfiller.work.service.RecordCommandService
import bg.taxfiller.work.service.RecordCore
import bg.taxfiller.work.service.RecordRulesRegistry
import bg.taxfiller.work.service.RecordViews
import bg.taxfiller.work.service.RecurringJobGenerator
import bg.taxfiller.work.service.RecurringPorts
import bg.taxfiller.work.service.TemplateJobMaker
import com.fasterxml.jackson.databind.node.ObjectNode
import io.kotest.assertions.throwables.shouldThrow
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

/** AF08: recurring work made from templates, from the compliance calendar's dates or the firm's own days, with a fixed clock. */
class RecurringJobGeneratorTest {
    private class Memory : RecurringWorkStore {
        var templates: List<RecordRow> = emptyList()
        var subjects: List<EngagementSubject> = emptyList()
        val existing = mutableSetOf<Pair<UUID, String>>()
        val claimed = mutableSetOf<Pair<UUID, String>>()

        override fun activeTemplates(firmId: UUID) = templates

        override fun firmsWithTemplates() = listOf(FIRM)

        override fun templatedServices(firmId: UUID) = emptySet<String>()

        override fun engagements(
            firmId: UUID,
            serviceKey: String,
        ) = subjects

        override fun jobExists(
            firmId: UUID,
            engagementId: UUID,
            period: String,
        ) = (engagementId to period) in existing

        override fun claim(row: RecurringJobRow) = claimed.add(row.engagementId to row.period)
    }

    private val store = MockStore()
    private val memory = Memory()
    private val commands = mock(RecordCommandService::class.java)
    private val checklists = mock(ChecklistService::class.java)
    private val calendarYears = mutableListOf<Int>()
    private var calendar: List<RuleDeadline> = emptyList()
    private val source = DeadlineSource { year, _ -> calendarYears.add(year).let { calendar } }
    private val made = mutableListOf<Pair<RecordKind, ObjectNode>>()
    private val clock = Clock.fixed(Instant.parse("2027-01-05T23:30:00Z"), ZoneOffset.UTC)
    private val core = RecordCore(store.store, inlineTransactions(), RecordRulesRegistry(emptyList()), mock(RecordViews::class.java), clock)
    private var known: List<KnownEngagement> = emptyList()
    private val projection =
        object : EngagementProjection {
            override fun started(
                firmId: UUID,
                serviceKey: String,
                engagement: KnownEngagement,
            ) = Unit

            override fun ended(
                firmId: UUID,
                serviceKey: String,
                engagement: KnownEngagement,
            ) = Unit

            override fun of(
                firmId: UUID,
                serviceKey: String,
            ) = known
        }
    private var scheduled = false
    private val flags = FeatureFlags { _, _, _ -> scheduled }
    private val maker = TemplateJobMaker(commands, checklists, Json.mapper)
    private val generator = RecurringJobGenerator(core, RecurringPorts(memory, source, maker, projection, flags))
    private val caller = member(UUID.randomUUID().toString(), "partner")
    private val subject = EngagementSubject(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID())

    init {
        `when`(commands.createIn(anyK(), anyK(), anyK(), anyK(), anyK())).thenAnswer {
            val kind = it.arguments[0] as RecordKind
            val data = it.arguments[2] as ObjectNode
            made += kind to data
            StoredRecord(it.arguments[4] as UUID, FIRM, null, 1, kind.initialStatus, data, NOW, NOW)
        }
        memory.subjects = listOf(subject)
    }

    private fun template(data: String): UUID {
        val record = aRecord("active", data, clientId = null, version = 3)
        memory.templates = memory.templates + store.rows.toRow(record)
        return record.id
    }

    private fun jobs() = made.filter { it.first == JobKind }.map { it.second }

    private fun tasks() = made.filter { it.first == TaskKind }.map { it.second }

    private val monthly = """{"name":"VAT","serviceKey":"vat","recurrence":"monthly","dueDaysAfterPeriod":10,"leadDays":45}"""

    @Test
    fun `the periods due from today to the lead days are made, earliest first`() {
        template(monthly)
        val (day, result) = generator.generate(caller, LocalDate.of(2027, 1, 5), null)
        day shouldBe LocalDate.of(2027, 1, 5)
        result.created shouldBe 2
        jobs().map { it.path("period").asText() } shouldBe listOf("2026-12", "2027-01")
        jobs().map { it.path("due").asText() } shouldBe listOf("2027-01-10", "2027-02-10")
    }

    @Test
    fun `an engagement known from the events has work without a job, within its own dates, once the schedule is on`() {
        template(monthly)
        val other = EngagementSubject(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID())
        known = listOf(KnownEngagement(other), KnownEngagement(subject, endsOn = LocalDate.of(2027, 1, 15)))
        generator.generate(caller, LocalDate.of(2027, 1, 5), null).second.created shouldBe 2
        jobs().map { it.path("engagementId").asText() }.toSet() shouldBe setOf(subject.engagementId.toString())
        scheduled = true
        val second = generator.generate(caller, LocalDate.of(2027, 1, 5), null).second
        second.created shouldBe 2
        second.existing shouldBe 1
        jobs().takeLast(2).map { it.path("engagementId").asText() }.toSet() shouldBe setOf(other.engagementId.toString())
    }

    @Test
    fun `a job takes its title, client, entity, engagement and service from the template and the engagement`() {
        template(monthly)
        generator.generate(caller, LocalDate.of(2027, 1, 5), null)
        val job = jobs().first()
        job.path("title").asText() shouldBe "VAT 2026-12"
        job.path("clientId").asText() shouldBe subject.clientId.toString()
        job.path("entityId").asText() shouldBe subject.entityId.toString()
        job.path("engagementId").asText() shouldBe subject.engagementId.toString()
        job.path("serviceKey").asText() shouldBe "vat"
    }

    @Test
    fun `today is the firm's day in Sofia, not UTC`() {
        template(monthly)
        generator.generate(caller, null, null).first shouldBe LocalDate.of(2027, 1, 6)
    }

    @Test
    fun `a template that names no rule never reads the rule packs`() {
        template(monthly)
        generator.generate(caller, LocalDate.of(2027, 1, 5), null)
        calendarYears shouldBe emptyList()
    }

    @Test
    fun `a quarterly template is due after the quarter ends`() {
        template("""{"name":"Q","serviceKey":"vat","recurrence":"quarterly","dueDaysAfterPeriod":30,"leadDays":45}""")
        generator.generate(caller, LocalDate.of(2027, 4, 1), null)
        jobs().map { it.path("period").asText() to it.path("due").asText() } shouldBe listOf("2027-Q1" to "2027-04-30")
    }

    @Test
    fun `a period due before the day is not made and the day itself is`() {
        template("""{"name":"Y","serviceKey":"vat","recurrence":"yearly","dueDaysAfterPeriod":90,"leadDays":0}""")
        generator.generate(caller, LocalDate.of(2027, 3, 31), null).second.created shouldBe 1
        jobs().single().path("due").asText() shouldBe "2027-03-31"
    }

    @Test
    fun `a period after the lead days is not made yet`() {
        template("""{"name":"Y","serviceKey":"vat","recurrence":"yearly","dueDaysAfterPeriod":90,"leadDays":10}""")
        generator.generate(caller, LocalDate.of(2027, 3, 1), null).second.created shouldBe 0
    }

    @Test
    fun `every engagement of the service gets the job`() {
        memory.subjects = listOf(subject, EngagementSubject(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID()))
        template(monthly)
        generator.generate(caller, LocalDate.of(2027, 1, 5), null).second.created shouldBe 4
    }

    @Test
    fun `a period that has a job is counted as existing and made again by nobody`() {
        template(monthly)
        memory.existing += subject.engagementId to "2026-12"
        val result = generator.generate(caller, LocalDate.of(2027, 1, 5), null).second
        result.created shouldBe 1
        result.existing shouldBe 1
        jobs().single().path("period").asText() shouldBe "2027-01"
    }

    @Test
    fun `a rerun makes nothing new, also when a made job was deleted since`() {
        template(monthly)
        generator.generate(caller, LocalDate.of(2027, 1, 5), null).second.created shouldBe 2
        made.clear()
        val again = generator.generate(caller, LocalDate.of(2027, 1, 5), null).second
        again.created shouldBe 0
        again.existing shouldBe 2
        made shouldBe emptyList()
    }

    @Test
    fun `the checklist steps and tasks of the template go with each job`() {
        val id =
            template(
                """{"name":"VAT","serviceKey":"vat","recurrence":"monthly","dueDaysAfterPeriod":10,"leadDays":45,
                    "checklist":["Collect invoices","Submit"],
                    "tasks":[{"title":"Remind client","dueOffsetDays":-3,"priority":"urgent"},{"title":"Archive"}]}""",
            )
        generator.generate(caller, LocalDate.of(2027, 1, 5), null)
        verify(checklists, org.mockito.Mockito.times(2)).append(anyK(), anyK(), anyK())
        tasks().size shouldBe 4
        val first = tasks().first()
        first.path("title").asText() shouldBe "Remind client"
        first.path("due").asText() shouldBe "2027-01-07"
        first.path("priority").asText() shouldBe "urgent"
        first.path("source").asText() shouldBe "template"
        first.path("templateKey").asText() shouldBe "recurring:$id@3"
        tasks()[1].path("due").asText() shouldBe "2027-01-10"
        tasks()[1].has("priority") shouldBe false
    }

    @Test
    fun `a template without checklist steps appends none`() {
        template(monthly)
        generator.generate(caller, LocalDate.of(2027, 1, 5), null)
        verify(checklists, never()).append(anyK(), anyK(), anyK())
    }

    @Test
    fun `a title is cut to 200 characters`() {
        template("""{"name":"${"N".repeat(300)}","serviceKey":"vat","recurrence":"monthly","dueDaysAfterPeriod":10,"leadDays":45}""")
        generator.generate(caller, LocalDate.of(2027, 1, 5), null)
        jobs()
            .first()
            .path("title")
            .asText()
            .length shouldBe 200
    }

    @Test
    fun `the compliance calendar gives the date of a template's rule`() {
        calendar =
            listOf(
                RuleDeadline("vat-return", setOf("vat"), "2026-12", LocalDate.of(2027, 1, 14)),
                RuleDeadline("vat-return", setOf("vat"), "2027-01", LocalDate.of(2027, 2, 14)),
                RuleDeadline("vat-return", setOf("vat"), "2027-02", LocalDate.of(2027, 3, 14)),
                RuleDeadline("other", setOf("vat"), "2027-01", LocalDate.of(2027, 1, 20)),
            )
        template("""{"name":"VAT","serviceKey":"vat","recurrence":"monthly","dueRule":"vat-return","leadDays":45}""")
        val result = generator.generate(caller, LocalDate.of(2027, 1, 5), null).second
        jobs().map { it.path("due").asText() } shouldBe listOf("2027-01-14", "2027-02-14")
        result.missingRules shouldBe emptyList()
    }

    @Test
    fun `the years read run from the year before to the year of the last lead day`() {
        calendar = listOf(RuleDeadline("vat-return", setOf("vat"), "2026", LocalDate.of(2027, 3, 31)))
        template("""{"name":"Y","serviceKey":"vat","recurrence":"yearly","dueRule":"vat-return","leadDays":400}""")
        generator.generate(caller, LocalDate.of(2027, 1, 5), null)
        calendarYears shouldBe listOf(2026, 2027, 2028)
    }

    @Test
    fun `a calendar date whose period is not of the template's recurrence is ignored`() {
        calendar =
            listOf(
                RuleDeadline("vat-return", setOf("vat"), "2027-Q1", LocalDate.of(2027, 1, 14)),
                RuleDeadline("vat-return", setOf("vat"), null, LocalDate.of(2027, 1, 15)),
            )
        template("""{"name":"VAT","serviceKey":"vat","recurrence":"monthly","dueRule":"vat-return","leadDays":45}""")
        generator.generate(caller, LocalDate.of(2027, 1, 5), null).second.created shouldBe 0
    }

    @Test
    fun `a rule the packs of the years read do not hold is reported by key only, sorted`() {
        template("""{"name":"A","serviceKey":"vat","recurrence":"monthly","dueRule":"zeta-rule","leadDays":45}""")
        template("""{"name":"B","serviceKey":"vat","recurrence":"monthly","dueRule":"alpha-rule","leadDays":45}""")
        val result = generator.generate(caller, LocalDate.of(2027, 1, 5), null).second
        result.missingRules shouldBe listOf("alpha-rule", "zeta-rule")
        result.templates shouldBe 2
        result.created shouldBe 0
    }

    @Test
    fun `a year outside 2020 to 2100 is refused`() {
        shouldThrow<ValidationFailedException> { generator.generate(caller, LocalDate.of(2019, 12, 31), null) }
            .problems() shouldBe listOf("asOf" to "out_of_range")
        shouldThrow<ValidationFailedException> { generator.generate(caller, LocalDate.of(2101, 1, 1), null) }
        generator.generate(caller, LocalDate.of(2100, 12, 31), null)
    }

    @Test
    fun `with no template nothing is made`() {
        val (_, result) = generator.generate(caller, LocalDate.of(2027, 1, 5), null)
        result.created shouldBe 0
        result.templates shouldBe 0
        made shouldBe emptyList()
    }

    @Test
    fun `the jobs are made by the system on behalf of the caller`() {
        template(monthly)
        generator.generate(caller, LocalDate.of(2027, 1, 5), null)
        val system: org.mockito.ArgumentCaptor<Caller> = org.mockito.ArgumentCaptor.forClass(Caller::class.java)
        verify(commands, org.mockito.Mockito.atLeastOnce()).createIn(anyK(), system.captureK(), anyK(), anyK(), anyK())
        system.value.principal shouldBe null
        system.value.actorId shouldBe caller.actorId
    }
}
