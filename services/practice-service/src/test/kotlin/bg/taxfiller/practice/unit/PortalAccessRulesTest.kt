package bg.taxfiller.practice.unit

import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.service.Draft
import bg.taxfiller.practice.service.PortalAccessAnnouncer
import bg.taxfiller.practice.service.PortalAccessRules
import bg.taxfiller.records.DuplicateRecordException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.ZoneOffset
import java.util.UUID

/** Portal access: one per active contact of the group, the entities and rights, the invitation and what is announced. */
class PortalAccessRulesTest {
    private val world = ClientWorld()
    private val announcer = mock(PortalAccessAnnouncer::class.java)
    private val rules = PortalAccessRules(world.clients, world.reader, announcer, Clock.fixed(NOW, ZoneOffset.UTC))
    private val caller = member("11111111-1111-1111-1111-111111111111", "accountant")
    private val client = world.client()
    private val contact = aRecord("active", clientId = client.id).also { world.has(RecordTables.CONTACT, it) }

    private fun draft(
        extra: String = "",
        before: StoredRecord? = null,
        contactId: UUID = contact.id,
    ) = Draft(caller, before?.id ?: UUID.randomUUID(), before, Json.obj("""{"clientId":"${client.id}","contactId":"$contactId"$extra}"""))

    private fun problem(block: () -> Unit) = shouldThrow<ValidationFailedException> { block() }.problems()

    @Test
    fun `an access for an active contact of the group is accepted and dated`() {
        rules.prepare(draft(""","rights":["sign"]""")).path("invitedAt").asText() shouldBe NOW.toString()
    }

    @Test
    fun `the contact must be of the same client group`() {
        val other = aRecord("active", clientId = UUID.randomUUID()).also { world.has(RecordTables.CONTACT, it) }
        problem { rules.prepare(draft(contactId = other.id)) } shouldBe listOf("contactId" to "not_found")
        problem { rules.prepare(draft(contactId = UUID.randomUUID())) } shouldBe listOf("contactId" to "not_found")
    }

    @Test
    fun `an inactive contact is not invited`() {
        val gone = aRecord("inactive", clientId = client.id).also { world.has(RecordTables.CONTACT, it) }
        problem { rules.prepare(draft(contactId = gone.id)) } shouldBe listOf("contactId" to "inactive")
    }

    @Test
    fun `a contact has one access`() {
        val other = aRecord("invited", clientId = client.id)
        `when`(world.reader.withField(RecordTables.PORTAL_ACCESS, caller.firmId, "contactId", contact.id.toString()))
            .thenReturn(listOf(world.rows.toRow(other)))
        shouldThrow<DuplicateRecordException> { rules.prepare(draft()) }
    }

    @Test
    fun `an access does not clash with itself`() {
        val own = aRecord("invited", """{"clientId":"${client.id}","contactId":"${contact.id}"}""", clientId = client.id)
        `when`(world.reader.withField(RecordTables.PORTAL_ACCESS, caller.firmId, "contactId", contact.id.toString()))
            .thenReturn(listOf(world.rows.toRow(own)))
        rules.prepare(draft(before = own))
    }

    @Test
    fun `the contact of an access never changes`() {
        val own = aRecord("invited", """{"clientId":"${client.id}","contactId":"${UUID.randomUUID()}"}""", clientId = client.id)
        problem { rules.prepare(draft(before = own)) } shouldBe listOf("contactId" to "immutable")
    }

    @Test
    fun `an edit keeps the original invitation date`() {
        val own =
            aRecord(
                "invited",
                """{"clientId":"${client.id}","contactId":"${contact.id}","invitedAt":"2027-01-01T00:00:00Z"}""",
                clientId = client.id,
            )
        rules.prepare(draft(before = own)).path("invitedAt").isMissingNode shouldBe true
    }

    @Test
    fun `an inactive contact may keep an access made before`() {
        val gone = aRecord("inactive", clientId = client.id).also { world.has(RecordTables.CONTACT, it) }
        val own = aRecord("active", """{"clientId":"${client.id}","contactId":"${gone.id}"}""", clientId = client.id)
        rules.prepare(draft(before = own, contactId = gone.id))
    }

    @Test
    fun `rights are sorted and without repeats`() {
        rules.prepare(draft(""","rights":["upload","sign","sign","approve"]""")).path("rights").map { it.asText() } shouldBe
            listOf("approve", "sign", "upload")
    }

    @Test
    fun `a right that does not exist is invalid at its index`() {
        problem { rules.prepare(draft(""","rights":["sign","delete"]""")) } shouldBe listOf("rights[1]" to "invalid")
    }

    @Test
    fun `entities are checked, sorted and without repeats`() {
        val a = aRecord("active", clientId = client.id).also { world.has(RecordTables.ENTITY, it) }
        val b = aRecord("active", clientId = client.id).also { world.has(RecordTables.ENTITY, it) }
        val ids = listOf(a.id, b.id).map { it.toString() }.sorted()
        rules.prepare(draft(""","entityIds":["${b.id}","${a.id}","${b.id}"]""")).path("entityIds").map { it.asText() } shouldBe ids
    }

    @Test
    fun `an entity of another group is not found at its index`() {
        val foreign = aRecord("active", clientId = UUID.randomUUID()).also { world.has(RecordTables.ENTITY, it) }
        problem { rules.prepare(draft(""","entityIds":["${foreign.id}"]""")) } shouldBe listOf("entityIds[0]" to "not_found")
    }

    @Test
    fun `no entity means the whole group`() {
        rules.prepare(draft()).path("entityIds").size() shouldBe 0
    }

    @Test
    fun `an invited access offers the invite command to a writer only`() {
        val invited = aRecord("invited")
        rules.commands(caller, invited).map { it.key } shouldBe listOf("invite")
        rules.commands(caller, aRecord("active")) shouldBe emptyList()
        rules.commands(member(roles = arrayOf("viewer")), invited) shouldBe emptyList()
    }

    @Test
    fun `removing forgets the invitation it waited for`() {
        val record = aRecord("invited", """{"invitationId":"i-1","accountId":"a-1"}""")
        val context = contextOf(caller, record)
        val data = rules.moving(context, PortalAccessKind.machine.move("invited", "removed", context))
        data.has("invitationId") shouldBe false
        data.path("accountId").asText() shouldBe "a-1"
    }

    @Test
    fun `inviting again forgets the account and sets a new invitation date`() {
        val record = aRecord("removed", """{"invitationId":"i-1","accountId":"a-1","invitedAt":"2026-01-01T00:00:00Z"}""")
        val context = contextOf(caller, record)
        val data = rules.moving(context, PortalAccessKind.machine.move("removed", "invited", context))
        data.has("accountId") shouldBe false
        data.has("invitationId") shouldBe false
        data.path("invitedAt").asText() shouldBe NOW.toString()
    }

    @Test
    fun `a change and a delete are announced`() {
        val record = aRecord("active")
        rules.saved(RecordChange(caller, null, record))
        verify(announcer).changed(record, caller.actorId)
        rules.saved(RecordChange(caller, record, null))
        verify(announcer).deleted(record, caller.actorId)
    }
}
