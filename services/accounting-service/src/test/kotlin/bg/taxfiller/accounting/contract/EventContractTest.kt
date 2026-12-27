package bg.taxfiller.accounting.contract

import bg.taxfiller.accounting.event.OutboxAccountingEventRecorder
import bg.taxfiller.accounting.event.PeriodFacts
import bg.taxfiller.accounting.event.ProfileChange
import bg.taxfiller.accounting.event.ProfileFacts
import bg.taxfiller.accounting.model.payroll.RunStatus
import bg.taxfiller.accounting.model.vat.PeriodStatus
import bg.taxfiller.messaging.AccountingEvents
import bg.taxfiller.messaging.OutboxWriter
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.time.Clock
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneOffset
import java.util.UUID

/** TP05: every event accounting-service records in its outbox, built by its own recorder, satisfies contracts/asyncapi/events.yaml. */
class EventContractTest {
    /** The mapper as Spring Boot configures it for the service: dates as ISO strings, not numbers. */
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build<ObjectMapper>()
    private val now = Instant.parse("2027-01-10T08:00:00Z")
    private val sent = mutableListOf<Pair<String, String>>()
    private val outbox = OutboxWriter { _, subject, payload, _ -> sent += subject to payload }
    private val recorder = OutboxAccountingEventRecorder(outbox, json, Clock.fixed(now, ZoneOffset.UTC))

    private fun id() = UUID.randomUUID()

    private val firm = id()
    private val actor = id().toString()

    private fun assertAllValid(vararg expected: String) {
        sent.map { it.first }.distinct() shouldContainAll expected.toList()
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    @Test
    fun `the profile events match the catalogue`() {
        ProfileChange.entries.forEach { recorder.profileChanged(actor, ProfileFacts(firm, id(), id(), id(), it)) }
        recorder.profileChanged(null, ProfileFacts(firm, id(), id(), id(), ProfileChange.EDITED))
        assertAllValid(AccountingEvents.PROFILE_CHANGED)
    }

    @Test
    fun `the VAT month events match the catalogue for every pair of statuses`() {
        val statuses = PeriodStatus.MACHINE.statuses
        statuses.forEach { from ->
            statuses.forEach { to -> recorder.periodMoved(actor, PeriodFacts(firm, id(), id(), id(), YearMonth.of(2026, 3), from, to)) }
        }
        assertAllValid(AccountingEvents.VAT_PERIOD_STATUS_CHANGED)
    }

    @Test
    fun `the payroll month events match the catalogue for every pair of statuses`() {
        val statuses = RunStatus.MACHINE.statuses
        statuses.forEach { from ->
            statuses.forEach { to -> recorder.payrollRunMoved(actor, PeriodFacts(firm, id(), id(), id(), YearMonth.of(2026, 3), from, to)) }
        }
        assertAllValid(AccountingEvents.PAYROLL_RUN_STATUS_CHANGED)
    }

    @Test
    fun `a payload that breaks the contract is refused`() {
        EventSchemaAssert.problems("accounting.profile.changed.v1", """{"eventId":"nope"}""").isNotEmpty() shouldBe true
        EventSchemaAssert.problems("accounting.nothing", "{}").single() shouldBe "accounting.nothing is not a channel of the catalogue"
    }
}
