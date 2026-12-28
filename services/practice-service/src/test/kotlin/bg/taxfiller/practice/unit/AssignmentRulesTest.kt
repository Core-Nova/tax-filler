package bg.taxfiller.practice.unit

import bg.taxfiller.practice.event.AccessFacts
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.AssignmentKind
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.service.AssignmentRules
import bg.taxfiller.practice.service.Draft
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.RecordLockedException
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.web.ForbiddenException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.ArgumentCaptor
import org.mockito.ArgumentMatchers.isNull
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.util.UUID

/** AF04: one assignment per client group, lead and backup differ, only active members, the access projection and its event. */
@Suppress("UNCHECKED_CAST")
class AssignmentRulesTest {
    private val world = ClientWorld()
    private val projection = mock(AccessProjection::class.java)
    private val events = mock(PracticeEventRecorder::class.java)
    private val rules = AssignmentRules(world.clients, world.reader, projection, events)
    private val caller = member(UUID.randomUUID().toString(), "partner")
    private val client = world.client()

    private fun draft(
        extra: String = "",
        before: StoredRecord? = null,
        id: UUID = before?.id ?: UUID.randomUUID(),
        clientId: UUID = client.id,
    ) = Draft(caller, id, before, Json.obj("""{"clientId":"$clientId"$extra}"""))

    private fun everyoneActive(active: Boolean = true) {
        `when`(projection.isActiveMember(anyK(), anyK())).thenReturn(active)
    }

    private fun problem(block: () -> Unit) = shouldThrow<ValidationFailedException> { block() }.problems()

    @Test
    fun `an assignment of a client group the caller may assign is accepted`() {
        everyoneActive()
        rules.prepare(draft(""","leadId":"lead","backupId":"backup","teamIds":["t1","t2"]""")).path("leadId").asText() shouldBe "lead"
    }

    @Test
    fun `a client group that does not exist or is hidden is not found on clientId`() {
        problem { rules.prepare(draft(clientId = UUID.randomUUID())) } shouldBe listOf("clientId" to "not_found")
        val hidden = ClientWorld(Decision.Deny(DenyReason.NOT_FOUND))
        val record = hidden.client()
        problem { AssignmentRules(hidden.clients, hidden.reader, projection, events).prepare(draft(clientId = record.id)) } shouldBe
            listOf("clientId" to "not_found")
    }

    @Test
    fun `a caller without client assign is forbidden`() {
        val denied = ClientWorld(Decision.Deny(DenyReason.PERMISSION_MISSING))
        val record = denied.client()
        shouldThrow<ForbiddenException> {
            AssignmentRules(denied.clients, denied.reader, projection, events).prepare(draft(clientId = record.id))
        }.code shouldBe "permission_missing"
    }

    @Test
    fun `a former client group takes no assignment`() {
        val former = world.client("former")
        shouldThrow<RecordLockedException> { rules.prepare(draft(clientId = former.id)) }.extensions["lockReason"] shouldBe "client_former"
    }

    @Test
    fun `a client group has one assignment`() {
        val other = aRecord("active", """{"clientId":"${client.id}"}""", clientId = client.id)
        `when`(
            world.reader.byClients(RecordTables.ASSIGNMENT, caller.firmId, listOf(client.id)),
        ).thenReturn(listOf(world.rows.toRow(other)))
        shouldThrow<DuplicateRecordException> { rules.prepare(draft()) }
    }

    @Test
    fun `an assignment may be edited without clashing with itself`() {
        val own = aRecord("active", """{"clientId":"${client.id}"}""", clientId = client.id)
        `when`(world.reader.byClients(RecordTables.ASSIGNMENT, caller.firmId, listOf(client.id))).thenReturn(listOf(world.rows.toRow(own)))
        rules.prepare(draft(before = own))
    }

    @Test
    fun `an assignment never moves to another client group`() {
        val own = aRecord("active", """{"clientId":"${UUID.randomUUID()}"}""", clientId = UUID.randomUUID())
        problem { rules.prepare(draft(before = own)) } shouldBe listOf("clientId" to "immutable")
    }

    @Test
    fun `the backup is not the lead`() {
        everyoneActive()
        problem { rules.prepare(draft(""","leadId":"ana","backupId":"ana"""")) } shouldBe listOf("backupId" to "same_as_lead")
    }

    @Test
    fun `a blank backup is no backup`() {
        everyoneActive()
        rules.prepare(draft(""","leadId":"","backupId":"" """))
    }

    @Test
    fun `a lead, backup or team member who is not an active member is refused on that field`() {
        everyoneActive(false)
        problem { rules.prepare(draft(""","leadId":"x"""")) } shouldBe listOf("leadId" to "not_member")
        problem { rules.prepare(draft(""","backupId":"x"""")) } shouldBe listOf("backupId" to "not_member")
        problem { rules.prepare(draft(""","teamIds":["x"]""")) } shouldBe listOf("teamIds" to "not_member")
    }

    @Test
    fun `an assignment naming nobody asks nothing of the member list`() {
        rules.prepare(draft(""","restricted":true"""))
        verify(projection, never()).isActiveMember(anyK(), anyK())
    }

    @Test
    fun `people already on the assignment are not checked again`() {
        everyoneActive(false)
        val before = aRecord("active", """{"clientId":"${client.id}","leadId":"gone","teamIds":["left"]}""", clientId = client.id)
        rules.prepare(draft(""","leadId":"gone","teamIds":["left"],"restricted":true""", before = before))
        problem { rules.prepare(draft(""","leadId":"gone","teamIds":["left","new"]""", before = before)) } shouldBe
            listOf("teamIds" to "not_member")
    }

    @Test
    fun `an edit that removes a member who left is allowed`() {
        everyoneActive(false)
        val before = aRecord("active", """{"clientId":"${client.id}","leadId":"gone"}""", clientId = client.id)
        rules.prepare(draft("""""", before = before))
    }

    private fun savedChange(data: String): RecordChange {
        val after = aRecord("active", data, clientId = client.id)
        return RecordChange(caller, null, after)
    }

    @Test
    fun `the projection gets the restriction and the sorted members without repeats`() {
        rules.saved(
            savedChange("""{"clientId":"${client.id}","restricted":true,"leadId":"zed","backupId":"amy","teamIds":["zed","bob",""]}"""),
        )
        val members: ArgumentCaptor<Set<String>> = ArgumentCaptor.forClass(Set::class.java) as ArgumentCaptor<Set<String>>
        verify(projection).clientAccessChanged(anyK(), anyK(), org.mockito.ArgumentMatchers.anyBoolean(), members.captureK(), isNull())
        members.value.toList() shouldBe listOf("amy", "bob", "zed")
    }

    @Test
    fun `the event names the restriction, the lead and the backup`() {
        rules.saved(savedChange("""{"clientId":"${client.id}","restricted":true,"leadId":"zed","backupId":"amy"}"""))
        val facts: ArgumentCaptor<AccessFacts> = ArgumentCaptor.forClass(AccessFacts::class.java)
        verify(events).clientAccessChanged(anyK(), anyK(), anyK(), facts.captureK())
        facts.value shouldBe AccessFacts(true, listOf("amy", "zed"), "zed", "amy")
    }

    @Test
    fun `a missing or null lead is announced as none`() {
        rules.saved(savedChange("""{"clientId":"${client.id}","leadId":null}"""))
        val facts: ArgumentCaptor<AccessFacts> = ArgumentCaptor.forClass(AccessFacts::class.java)
        verify(events).clientAccessChanged(anyK(), anyK(), anyK(), facts.captureK())
        facts.value shouldBe AccessFacts(false, emptyList(), null, null)
    }

    @Test
    fun `a deleted assignment leaves the client unrestricted with nobody assigned`() {
        val before = aRecord("active", """{"clientId":"${client.id}","restricted":true,"leadId":"zed"}""", clientId = client.id)
        rules.saved(RecordChange(caller, before, null))
        verify(projection).clientAccessChanged(before.firmId, before.clientId, false, emptySet(), null)
    }

    @Test
    fun `an assignment is always active and written with client assign`() {
        AssignmentKind.initialStatus shouldBe "active"
        AssignmentKind.writePermission shouldBe "client.assign"
        AssignmentKind.machine.statuses shouldBe setOf("active")
    }

    @Test
    fun `the client of an assignment is named in its data`() {
        rules.clientIdOf(draft()) shouldBe client.id
    }
}
