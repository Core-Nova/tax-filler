package bg.taxfiller.compliance.contract

import bg.taxfiller.compliance.event.AmlFileFacts
import bg.taxfiller.compliance.event.OutboxComplianceEventRecorder
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.OutboxWriter
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** V47: `compliance.aml.clearance_ended.v1` satisfies its schema and says nothing but ids and times. */
class ClearanceEventContractTest {
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build<ObjectMapper>()
    private val sent = mutableListOf<Pair<String, String>>()
    private val clock = Clock.fixed(Instant.parse("2027-01-10T08:00:00Z"), ZoneOffset.UTC)
    private val recorder = OutboxComplianceEventRecorder(OutboxWriter { _, subject, payload, _ -> sent += subject to payload }, json, clock)

    @Test
    fun `the end of a clearance matches the catalogue, from a member and from the sweep`() {
        val facts = AmlFileFacts(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), rating = null)
        recorder.amlFile(ComplianceEvents.AML_CLEARANCE_ENDED, UUID.randomUUID().toString(), facts)
        recorder.amlFile(ComplianceEvents.AML_CLEARANCE_ENDED, null, facts)
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
        json.readTree(sent.last().second).has("rating") shouldBe false
    }
}
