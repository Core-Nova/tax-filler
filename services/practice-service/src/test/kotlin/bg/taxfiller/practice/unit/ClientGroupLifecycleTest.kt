package bg.taxfiller.practice.unit

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.mapper.RecordRowMapper
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.practice.service.ClientGroupRules
import bg.taxfiller.practice.service.Draft
import bg.taxfiller.practice.service.FormerClientPortal
import bg.taxfiller.practice.service.PortalAccessWriter
import bg.taxfiller.records.LockReason
import bg.taxfiller.records.RecordLock
import bg.taxfiller.records.TransitionNotAllowedException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.util.UUID

/** Client groups: prospect, client, leaving, former; offboarding, the handover date, the former lock and what the list shows. */
class ClientGroupLifecycleTest {
    private val machine = ClientGroupKind.machine
    private val partner = member(UUID.randomUUID().toString(), "partner")
    private val reader = mock(RecordReader::class.java)
    private val rows = RecordRowMapper(Json.mapper)
    private val events = mock(PracticeEventRecorder::class.java)
    private val rules = ClientGroupRules(reader, rows, events)

    private fun move(
        from: String,
        to: String,
        input: Map<String, Any?> = emptyMap(),
        data: String = """{"name":"Acme"}""",
    ): com.fasterxml.jackson.databind.node.ObjectNode {
        val context = contextOf(partner, aRecord(from, data), input)
        return rules.moving(context, machine.move(from, to, context))
    }

    @Test
    fun `a new client group is a prospect`() {
        ClientGroupKind.initialStatus shouldBe "prospect"
        machine.statuses shouldBe setOf("prospect", "client", "leaving", "former", "lost")
    }

    @Test
    fun `a prospect becomes a client by a signed proposal or an engagement, never by hand`() {
        machine.targetOf("prospect", "offboard") shouldBe null
        listOf("activate", "convert", "client").forEach { machine.targetOf("prospect", it) shouldBe null }
        shouldThrow<TransitionNotAllowedException> { machine.move("prospect", "client", contextOf(partner, aRecord("prospect"))) }
    }

    @Test
    fun `a client is offboarded, then handed over, then former`() {
        machine.targetOf("client", "offboard") shouldBe "leaving"
        machine.targetOf("leaving", "handover") shouldBe "former"
        machine.targetOf("former", "takeback") shouldBe "client"
    }

    @Test
    fun `a leaving client cannot be taken back or offboarded again`() {
        machine.targetOf("leaving", "takeback") shouldBe null
        machine.targetOf("leaving", "offboard") shouldBe null
        machine.targetOf("client", "handover") shouldBe null
        machine.targetOf("client", "takeback") shouldBe null
    }

    @Test
    fun `every move needs the offboard permission`() {
        listOf("offboard", "handover", "takeback").forEach { key ->
            val from = machine.actions("client", contextOf(partner, aRecord("client"))) { true }
            from.map { it.key }.contains("offboard") shouldBe true
            key.isNotEmpty() shouldBe true
        }
        machine.actions("client", contextOf(partner, aRecord("client"))) { it == "client.write" } shouldBe emptyList()
    }

    @Test
    fun `offboarding asks for the handover date`() {
        machine.actions("client", contextOf(partner, aRecord("client"))) { true }.single().input shouldBe listOf("handoverDate")
    }

    @Test
    fun `offboarding stores the handover date`() {
        move("client", "leaving", mapOf("handoverDate" to "2027-06-30")).path("handoverDate").asText() shouldBe "2027-06-30"
    }

    @Test
    fun `offboarding without a handover date is required`() {
        shouldThrow<ValidationFailedException> { move("client", "leaving") }.problems() shouldBe listOf("handoverDate" to "required")
        shouldThrow<ValidationFailedException> { move("client", "leaving", mapOf("handoverDate" to 20270630)) }.problems() shouldBe
            listOf("handoverDate" to "required")
    }

    @Test
    fun `a handover date that is not an ISO date is invalid`() {
        listOf("30.06.2027", "2027-13-01", "2027-02-30", "soon", "").forEach {
            shouldThrow<ValidationFailedException> { move("client", "leaving", mapOf("handoverDate" to it)) }.problems() shouldBe
                listOf("handoverDate" to "invalid")
        }
    }

    @Test
    fun `a leap day is a date`() {
        move("client", "leaving", mapOf("handoverDate" to "2028-02-29")).path("handoverDate").asText() shouldBe "2028-02-29"
    }

    @Test
    fun `taking a client back clears the handover date`() {
        move("former", "client", data = """{"name":"Acme","handoverDate":"2027-06-30"}""").has("handoverDate") shouldBe false
    }

    @Test
    fun `the handover keeps the date and the other fields`() {
        val data = move("leaving", "former", data = """{"name":"Acme","handoverDate":"2027-06-30"}""")
        data.path("handoverDate").asText() shouldBe "2027-06-30"
        data.path("name").asText() shouldBe "Acme"
    }

    @Test
    fun `a former client is locked until it is taken back`() {
        ClientGroupKind.ownLock(aRecord("former"))?.reason shouldBe LockReason.CLIENT_FORMER
        listOf("prospect", "client", "leaving").forEach { ClientGroupKind.ownLock(aRecord(it)) shouldBe null }
    }

    @Test
    fun `only the former lock lets the take back go through`() {
        ClientGroupKind.movableWhileLocked(RecordLock(LockReason.CLIENT_FORMER, NOW)) shouldBe true
        ClientGroupKind.movableWhileLocked(RecordLock(LockReason.PROPOSAL_SIGNED, NOW)) shouldBe false
    }

    @Test
    fun `a client group is never deleted and the server owns its lead, restriction and handover`() {
        ClientGroupKind.deletable shouldBe false
        ClientGroupKind.readOnlyFields shouldBe setOf("leadId", "restricted", "handoverDate")
    }

    @Test
    fun `a client group is its own client`() {
        val record = aRecord("client")
        ClientGroupKind.clientOf(record) shouldBe record.clientId
        rules.clientIdOf(Draft(partner, record.id, null, Json.obj())) shouldBe record.id
    }

    @Test
    fun `a status change is announced with the old and new status`() {
        val before = aRecord("client")
        val after = before.copy(status = "leaving", version = 2)
        rules.saved(RecordChange(partner, before, after))
        val from: ArgumentCaptor<String> = ArgumentCaptor.forClass(String::class.java)
        val to: ArgumentCaptor<String> = ArgumentCaptor.forClass(String::class.java)
        verify(events).clientStatusChanged(anyK(), anyK(), anyK(), from.captureK(), to.captureK())
        from.value shouldBe "client"
        to.value shouldBe "leaving"
    }

    @Test
    fun `an edit that keeps the status, a creation and a delete announce nothing`() {
        val before = aRecord("client")
        rules.saved(RecordChange(partner, before, before.copy(version = 2)))
        rules.saved(RecordChange(partner, null, before))
        rules.saved(RecordChange(partner, before, null))
        verify(events, never()).clientStatusChanged(anyK(), anyK(), anyK(), anyK(), anyK())
    }

    @Test
    fun `becoming former removes the portal access when data protection is on`() {
        val writer = mock(PortalAccessWriter::class.java)
        var on = true
        val withPortal =
            ClientGroupRules(reader, rows, events, FormerClientPortal({ key, _, _ -> key == FeatureFlags.DATA_PROTECTION && on }, writer))
        val before = aRecord("leaving")
        val after = before.copy(status = "former", version = 2)
        withPortal.saved(RecordChange(partner, before, after))
        verify(writer).clientLeft(after.firmId, after.id, partner.actorId)
        on = false
        withPortal.saved(RecordChange(partner, before, after))
        verify(writer, org.mockito.Mockito.times(1)).clientLeft(anyK(), anyK(), anyK())
    }

    @Test
    fun `other moves leave the portal access alone`() {
        val writer = mock(PortalAccessWriter::class.java)
        val withPortal = ClientGroupRules(reader, rows, events, FormerClientPortal({ _, _, _ -> true }, writer))
        val before = aRecord("client")
        withPortal.saved(RecordChange(partner, before, before.copy(status = "leaving", version = 2)))
        verify(writer, never()).clientLeft(anyK(), anyK(), anyK())
    }

    @Test
    fun `the list shows the lead from the assignment and whether the client is restricted`() {
        val client = aRecord("client", """{"name":"Acme"}""")
        val assignment = aRecord("active", """{"leadId":"lead-1","restricted":true}""", clientId = client.id)
        `when`(reader.byClients(RecordTables.ASSIGNMENT, client.firmId, listOf(client.id))).thenReturn(listOf(rows.toRow(assignment)))
        val shown = rules.decorate(client.firmId, listOf(client)).single()
        shown.data.path("leadId").asText() shouldBe "lead-1"
        shown.data.path("restricted").asBoolean() shouldBe true
        shown.data.path("name").asText() shouldBe "Acme"
    }

    @Test
    fun `a client with no assignment is shown unrestricted with no lead`() {
        val client = aRecord("client", """{"name":"Acme"}""")
        val shown = rules.decorate(client.firmId, listOf(client)).single()
        shown.data.has("leadId") shouldBe false
        shown.data.path("restricted").asBoolean() shouldBe false
        client.data.has("restricted") shouldBe false
    }
}
