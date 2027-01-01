package bg.taxfiller.practice.unit

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.event.EngagementFacts
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.EngagementKind
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.service.ClientActivation
import bg.taxfiller.practice.service.Draft
import bg.taxfiller.practice.service.EngagementEffects
import bg.taxfiller.practice.service.EngagementEvents
import bg.taxfiller.practice.service.EngagementPeriods
import bg.taxfiller.practice.service.EngagementRules
import bg.taxfiller.practice.service.FeeTermsRules
import bg.taxfiller.practice.service.ServiceCatalogue
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** Engagements: entity, service and fee checks, dates, the period code of the events and what starting or ending one sets off. */
class EngagementRulesTest {
    private val world = ClientWorld()
    private val store = StoreMocks()
    private val events = mock(PracticeEventRecorder::class.java)
    private val catalogue = ServiceCatalogue(world.reader, world.rows)
    private val clock = Clock.fixed(NOW, ZoneOffset.UTC)
    private val activation = ClientActivation(store.store, events, clock)
    private val currencies = CurrencyCalendar(mapOf(2020 to "BGN", 2026 to "EUR"))
    private val rules = rulesAt(clock)
    private val caller = member("11111111-1111-1111-1111-111111111111", "accountant")
    private val client = world.client("prospect")
    private val entity = aRecord("active", clientId = client.id).also { world.has(RecordTables.ENTITY, it) }

    private fun rulesAt(clock: Clock) =
        EngagementRules(
            world.clients,
            world.reader,
            catalogue,
            EngagementEffects(EngagementEvents(EngagementPeriods(catalogue), events), activation),
            clock,
            FeeTermsRules({ _, _, _ -> true }, currencies),
        )

    private fun service(
        key: String,
        status: String = "live",
        recurrence: String? = "monthly",
    ) = aRecord(status, """{"key":"$key"${recurrence?.let { ""","recurrence":"$it"""" } ?: ""}}""").also {
        `when`(world.reader.withField(RecordTables.SERVICE, caller.firmId, "key", key)).thenReturn(listOf(world.rows.toRow(it)))
    }

    private fun draft(
        extra: String = "",
        before: StoredRecord? = null,
        service: String = "vat",
    ) = Draft(caller, UUID.randomUUID(), before, Json.obj("""{"entityId":"${entity.id}","serviceKey":"$service"$extra}"""))

    private fun problem(block: () -> Unit) = shouldThrow<ValidationFailedException> { block() }.problems()

    @Test
    fun `an engagement for a live service of an entity of a writable group is accepted`() {
        service("vat")
        rules.prepare(draft(""","from":"2027-01-01","fee":{"amount":"100.00","currency":"EUR"}""")).path("serviceKey").asText() shouldBe
            "vat"
    }

    @Test
    fun `an unknown or retired service is refused on serviceKey`() {
        problem { rules.prepare(draft(service = "nope")) } shouldBe listOf("serviceKey" to "not_found")
        service("old", status = "retired")
        problem { rules.prepare(draft(service = "old")) } shouldBe listOf("serviceKey" to "retired")
    }

    @Test
    fun `an unknown entity is refused on entityId`() {
        service("vat")
        val other = Draft(caller, UUID.randomUUID(), null, Json.obj("""{"entityId":"${UUID.randomUUID()}","serviceKey":"vat"}"""))
        problem { rules.prepare(other) } shouldBe listOf("entityId" to "not_found")
    }

    @Test
    fun `entity and service never change`() {
        service("vat")
        val before = aRecord("active", """{"entityId":"${entity.id}","serviceKey":"vat"}""", clientId = client.id)
        problem {
            rules.prepare(draft(before = before).copy(data = Json.obj("""{"entityId":"${UUID.randomUUID()}","serviceKey":"vat"}""")))
        } shouldBe
            listOf("entityId" to "immutable")
        problem { rules.prepare(draft(before = before, service = "other")) } shouldBe listOf("serviceKey" to "immutable")
    }

    @Test
    fun `a retired service does not block an edit of an existing engagement`() {
        service("old", status = "retired")
        val before = aRecord("active", """{"entityId":"${entity.id}","serviceKey":"old"}""", clientId = client.id)
        rules.prepare(draft(before = before, service = "old"))
    }

    @Test
    fun `the end date is not before the start date`() {
        service("vat")
        problem { rules.prepare(draft(""","from":"2027-05-01","to":"2027-04-30"""")) } shouldBe listOf("to" to "before_from")
        rules.prepare(draft(""","from":"2027-05-01","to":"2027-05-01""""))
    }

    @Test
    fun `a fee is in the currency of the year the engagement starts`() {
        service("vat")
        problem { rules.prepare(draft(""","from":"2027-01-01","fee":{"amount":"1","currency":"BGN"}""")) } shouldBe
            listOf("fee.currency" to "wrong_currency")
        rules.prepare(draft(""","from":"2024-01-01","fee":{"amount":"1","currency":"BGN"}"""))
        rules.prepare(draft(""","fee":{"amount":"1","currency":"USD"}"""))
    }

    @Test
    fun `the client of an engagement is the client of its entity`() {
        rules.clientIdOf(draft()) shouldBe client.id
    }

    private fun end(
        input: Map<String, Any?>,
        data: String = """{"entityId":"${entity.id}","serviceKey":"vat","from":"2027-01-01"}""",
    ): String {
        val context = contextOf(caller, aRecord("active", data, clientId = client.id), input)
        return rules.moving(context, EngagementKind.machine.move("active", "ended", context)).path("to").asText()
    }

    @Test
    fun `ending takes the end date given`() {
        end(mapOf("endDate" to "2027-06-30")) shouldBe "2027-06-30"
    }

    @Test
    fun `ending with no date takes the planned end, else today`() {
        end(emptyMap(), """{"entityId":"${entity.id}","serviceKey":"vat","from":"2027-01-01","to":"2027-12-31"}""") shouldBe "2027-12-31"
        end(emptyMap()) shouldBe "2027-03-01"
    }

    @Test
    fun `ending just after midnight in Sofia takes the new day, not the UTC one`() {
        val newYear = Clock.fixed(Instant.parse("2027-12-31T22:30:00Z"), ZoneOffset.UTC)
        val data = """{"entityId":"${entity.id}","serviceKey":"vat","from":"2027-01-01"}"""
        val context = contextOf(caller, aRecord("active", data, clientId = client.id), emptyMap())
        val moved = rulesAt(newYear).moving(context, EngagementKind.machine.move("active", "ended", context))
        moved.path("to").asText() shouldBe "2028-01-01"
    }

    @Test
    fun `an end date before the start or not a date is refused`() {
        shouldThrow<ValidationFailedException> { end(mapOf("endDate" to "2026-12-31")) }.problems() shouldBe
            listOf("endDate" to "before_from")
        shouldThrow<ValidationFailedException> { end(mapOf("endDate" to "later")) }.problems() shouldBe listOf("endDate" to "invalid")
        shouldThrow<ValidationFailedException> { end(mapOf("endDate" to 5)) }.problems() shouldBe listOf("endDate" to "invalid")
    }

    private fun created(
        recurrence: String?,
        from: String,
    ): EngagementFacts {
        service("vat", recurrence = recurrence)
        val after = aRecord("active", """{"entityId":"${entity.id}","serviceKey":"vat","from":"$from"}""", clientId = client.id)
        rules.saved(RecordChange(caller, null, after))
        val facts: ArgumentCaptor<EngagementFacts> = ArgumentCaptor.forClass(EngagementFacts::class.java)
        verify(events).engagementCreated(anyK(), anyK(), facts.captureK())
        return facts.value
    }

    @Test
    fun `a monthly service has a month as its period`() {
        val facts = created("monthly", "2027-03-15")
        facts.period shouldBe "2027-03"
        facts.entityId shouldBe entity.id
    }

    @Test
    fun `a quarterly service has a quarter as its period`() {
        val dates = listOf("2027-01-01" to "2027-Q1", "2027-03-31" to "2027-Q1", "2027-04-01" to "2027-Q2", "2027-12-31" to "2027-Q4")
        dates.forEach { (date, period) ->
            val facts = created("quarterly", date)
            facts.period shouldBe period
            org.mockito.Mockito.clearInvocations(events)
        }
    }

    @Test
    fun `any other service has the year as its period`() {
        created("yearly", "2027-06-01").period shouldBe "2027"
    }

    @Test
    fun `a service no longer in the catalogue falls back to the year`() {
        val after = aRecord("active", """{"entityId":"${entity.id}","serviceKey":"gone","from":"2027-06-01"}""", clientId = client.id)
        rules.saved(RecordChange(caller, null, after))
        val facts: ArgumentCaptor<EngagementFacts> = ArgumentCaptor.forClass(EngagementFacts::class.java)
        verify(events).engagementCreated(anyK(), anyK(), facts.captureK())
        facts.value.period shouldBe "2027"
    }

    @Test
    fun `starting an engagement makes a prospect a client`() {
        service("vat")
        `when`(store.reader.findForUpdate(RecordTables.CLIENT_GROUP, client.firmId, client.id)).thenReturn(world.rows.toRow(client))
        rules.saved(
            RecordChange(caller, null, aRecord("active", """{"entityId":"${entity.id}","serviceKey":"vat"}""", clientId = client.id)),
        )
        verify(events).clientStatusChanged(anyK(), anyK(), anyK(), anyK(), anyK())
    }

    @Test
    fun `ending an active engagement announces it with the end date`() {
        service("vat")
        val before = aRecord("active", """{"entityId":"${entity.id}","serviceKey":"vat"}""", clientId = client.id)
        val after = before.copy(status = "ended", version = 2, data = before.data.deepCopy().put("to", "2027-06-30"))
        rules.saved(RecordChange(caller, before, after))
        val facts: ArgumentCaptor<EngagementFacts> = ArgumentCaptor.forClass(EngagementFacts::class.java)
        verify(events).engagementEnded(anyK(), anyK(), facts.captureK())
        facts.value.period shouldBe "2027-06"
    }

    @Test
    fun `deleting an active engagement announces the end, deleting an ended one does not`() {
        service("vat")
        val active = aRecord("active", """{"entityId":"${entity.id}","serviceKey":"vat"}""", clientId = client.id)
        rules.saved(RecordChange(caller, active, null))
        verify(events).engagementEnded(anyK(), anyK(), anyK())
        rules.saved(RecordChange(caller, active.copy(status = "ended"), null))
        verify(events, org.mockito.Mockito.times(1)).engagementEnded(anyK(), anyK(), anyK())
    }

    @Test
    fun `an edit that keeps it active announces nothing`() {
        val active = aRecord("active", """{"entityId":"${entity.id}","serviceKey":"vat"}""", clientId = client.id)
        rules.saved(RecordChange(caller, active, active.copy(version = 2)))
        verify(events, never()).engagementEnded(anyK(), anyK(), anyK())
        verify(events, never()).engagementCreated(anyK(), anyK(), anyK())
    }

    @Test
    fun `an engagement made by a signed proposal is not deleted`() {
        rules.deleteBlocker(aRecord("active", """{"proposalId":"${UUID.randomUUID()}"}""")) shouldBe "from_proposal"
        rules.deleteBlocker(aRecord("active", "{}")) shouldBe null
    }

    @Test
    fun `an engagement is written with client write and the server owns the proposal id`() {
        EngagementKind.writePermission shouldBe "client.write"
        EngagementKind.readOnlyFields shouldBe setOf("proposalId")
        LocalDate.parse("2027-03-01").year shouldBe 2027
    }
}
