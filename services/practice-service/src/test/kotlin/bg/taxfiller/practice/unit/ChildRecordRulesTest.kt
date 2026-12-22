package bg.taxfiller.practice.unit

import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.service.ContactRules
import bg.taxfiller.practice.service.Draft
import bg.taxfiller.practice.service.EntityRules
import bg.taxfiller.practice.service.FactRules
import bg.taxfiller.practice.service.PortalAccessWriter
import bg.taxfiller.records.RecordLockedException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** Entities, contacts and pinned facts of a client group: references, roles, delete blockers and the pin limit. */
class ChildRecordRulesTest {
    private val world = ClientWorld()
    private val caller = member("11111111-1111-1111-1111-111111111111", "accountant")
    private val client = world.client()

    private fun draft(
        data: String,
        before: bg.taxfiller.practice.model.StoredRecord? = null,
    ) = Draft(caller, UUID.randomUUID(), before, Json.obj(data))

    private fun problem(block: () -> Unit) = shouldThrow<ValidationFailedException> { block() }.problems()

    /** Noon UTC: tomorrow has begun east of UTC+12, so a date one day ahead is today somewhere. */
    private val today = LocalDate.of(2026, 3, 31)

    private fun entityRules() =
        EntityRules(world.clients, world.reader, Clock.fixed(today.atTime(12, 0).toInstant(ZoneOffset.UTC), ZoneOffset.UTC))

    private fun entityOf(client: UUID = this.client.id) = aRecord("active", clientId = client).also { world.has(RecordTables.ENTITY, it) }

    // entities

    @Test
    fun `an entity of a client group the caller may write is accepted`() {
        entityRules().prepare(draft("""{"clientId":"${client.id}","name":"Acme Ltd"}""")).path("name").asText() shouldBe
            "Acme Ltd"
    }

    @Test
    fun `an entity needs an existing client group`() {
        problem { entityRules().prepare(draft("""{"name":"x"}""")) } shouldBe listOf("clientId" to "not_found")
        problem { entityRules().prepare(draft("""{"clientId":"${UUID.randomUUID()}"}""")) } shouldBe
            listOf("clientId" to "not_found")
    }

    @Test
    fun `an entity of a former client group is locked`() {
        val former = world.client("former")
        shouldThrow<RecordLockedException> { entityRules().prepare(draft("""{"clientId":"${former.id}"}""")) }
    }

    @Test
    fun `an entity never moves to another client group`() {
        val before = aRecord("active", clientId = UUID.randomUUID())
        problem { entityRules().prepare(draft("""{"clientId":"${client.id}"}""", before)) } shouldBe
            listOf("clientId" to "immutable")
    }

    @Test
    fun `a size class is stored with the date it was determined for`() {
        val data = entityRules().prepare(draft("""{"clientId":"${client.id}","sizeClass":"small","sizeClassAsOf":"2025-12-31"}"""))
        data.path("sizeClass").asText() shouldBe "small"
        data.path("sizeClassAsOf").asText() shouldBe "2025-12-31"
        entityRules()
            .prepare(
                draft("""{"clientId":"${client.id}","sizeClass":"micro","sizeClassAsOf":"$today"}"""),
            ).has("sizeClass") shouldBe
            true
    }

    @Test
    fun `an entity without a size class needs no date`() {
        entityRules().prepare(draft("""{"clientId":"${client.id}","name":"Acme Ltd"}""")).has("sizeClassAsOf") shouldBe false
    }

    @Test
    fun `a size class without its date, or a date without a class, is refused`() {
        problem { entityRules().prepare(draft("""{"clientId":"${client.id}","sizeClass":"small"}""")) } shouldBe
            listOf("sizeClassAsOf" to "required")
        problem { entityRules().prepare(draft("""{"clientId":"${client.id}","sizeClassAsOf":"2025-12-31"}""")) } shouldBe
            listOf("sizeClass" to "required")
    }

    @Test
    fun `a size class date after today everywhere is refused`() {
        problem {
            entityRules().prepare(draft("""{"clientId":"${client.id}","sizeClass":"small","sizeClassAsOf":"${today.plusDays(2)}"}"""))
        } shouldBe listOf("sizeClassAsOf" to "in_future")
        // Tomorrow in UTC is already today east of it: accepted.
        entityRules().prepare(draft("""{"clientId":"${client.id}","sizeClass":"small","sizeClassAsOf":"${today.plusDays(1)}"}"""))
    }

    @Test
    fun `an entity with contacts or facts is not deleted`() {
        val entity = entityOf()
        val rules = entityRules()
        rules.deleteBlocker(entity) shouldBe null
        `when`(world.reader.referencing(RecordTables.CONTACT, entity.firmId, entity.id)).thenReturn(1)
        rules.deleteBlocker(entity) shouldBe "has_contacts"
        `when`(world.reader.referencing(RecordTables.CONTACT, entity.firmId, entity.id)).thenReturn(0)
        `when`(world.reader.referencing(RecordTables.FACT, entity.firmId, entity.id)).thenReturn(2)
        rules.deleteBlocker(entity) shouldBe "has_facts"
    }

    // contacts

    private val portal = mock(PortalAccessWriter::class.java)
    private val contacts = ContactRules(world.clients, portal, world.reader)

    @Test
    fun `a contact's role names an entity of the same group`() {
        val entity = entityOf()
        contacts.prepare(draft("""{"clientId":"${client.id}","roles":[{"entityId":"${entity.id}","role":"owner"}]}"""))
    }

    @Test
    fun `a role without an entity means the whole group`() {
        contacts.prepare(draft("""{"clientId":"${client.id}","roles":[{"role":"owner"}]}"""))
    }

    @Test
    fun `a role naming an entity of another group is refused with its index`() {
        val own = entityOf()
        val foreign = entityOf(UUID.randomUUID())
        problem {
            contacts.prepare(draft("""{"clientId":"${client.id}","roles":[{"entityId":"${own.id}"},{"entityId":"${foreign.id}"}]}"""))
        } shouldBe listOf("roles[1].entityId" to "not_found")
    }

    @Test
    fun `a role naming an unknown entity is refused`() {
        problem { contacts.prepare(draft("""{"clientId":"${client.id}","roles":[{"entityId":"${UUID.randomUUID()}"}]}""")) } shouldBe
            listOf("roles[0].entityId" to "not_found")
    }

    @Test
    fun `a contact change goes to the portal access writer`() {
        val change = RecordChange(caller, null, aRecord("active", clientId = client.id))
        contacts.saved(change)
        verify(portal).contactChanged(change)
    }

    @Test
    fun `a contact other records link to is not deleted`() {
        val contact = aRecord("active", clientId = client.id)
        contacts.deleteBlocker(contact) shouldBe null
        `when`(world.reader.withField(RecordTables.RELATED_PERSON, contact.firmId, "contactId", contact.id.toString()))
            .thenReturn(listOf(world.rows.toRow(aRecord("active"))))
        contacts.deleteBlocker(contact) shouldBe "has_related"
    }

    @Test
    fun `a contact linked from the other side is not deleted either`() {
        val contact = aRecord("active", clientId = client.id)
        `when`(world.reader.withField(RecordTables.RELATED_PERSON, contact.firmId, "relatedContactId", contact.id.toString()))
            .thenReturn(listOf(world.rows.toRow(aRecord("active"))))
        contacts.deleteBlocker(contact) shouldBe "has_related"
    }

    // facts

    private var crm = false
    private val facts = FactRules(world.clients, world.reader, { key, _, _ -> key == FeatureFlags.CRM && crm })

    @Test
    fun `the person who pins a fact is recorded as its pinner`() {
        facts.prepare(draft("""{"clientId":"${client.id}","text":"Prefers e-mail"}""")).path("pinnedBy").asText() shouldBe caller.sub
    }

    @Test
    fun `a caller whose id is not a UUID pins as nobody`() {
        val odd = member("not-a-uuid", "accountant")
        val data =
            FactRules(world.clients, world.reader) { _, _, _ -> false }
                .prepare(Draft(odd, UUID.randomUUID(), null, Json.obj("""{"clientId":"${client.id}","pinnedBy":"forged"}""")))
        data.has("pinnedBy") shouldBe false
    }

    @Test
    fun `an edit keeps the original pinner`() {
        val before = aRecord("pinned", """{"clientId":"${client.id}","pinnedBy":"original"}""", clientId = client.id)
        facts.prepare(draft("""{"clientId":"${client.id}","text":"x","pinnedBy":"forged"}""", before)).path("pinnedBy").asText() shouldBe
            "original"
    }

    @Test
    fun `a fact's entity must belong to the group`() {
        val foreign = entityOf(UUID.randomUUID())
        problem { facts.prepare(draft("""{"clientId":"${client.id}","entityId":"${foreign.id}"}""")) } shouldBe
            listOf("entityId" to "not_found")
        facts.prepare(draft("""{"clientId":"${client.id}","entityId":"${entityOf().id}"}"""))
    }

    @Test
    fun `at most ten facts are pinned when the CRM flag is on`() {
        crm = true
        val pinned = (1..10).map { world.rows.toRow(aRecord("pinned", clientId = client.id)) }
        `when`(world.reader.byClients(RecordTables.FACT, caller.firmId, listOf(client.id))).thenReturn(pinned)
        problem { facts.prepare(draft("""{"clientId":"${client.id}","text":"eleventh"}""")) } shouldBe listOf("text" to "limit_reached")
        FactRules.MAX_PINNED shouldBe 10
    }

    @Test
    fun `nine pinned facts leave room for one more`() {
        crm = true
        `when`(world.reader.byClients(RecordTables.FACT, caller.firmId, listOf(client.id)))
            .thenReturn((1..9).map { world.rows.toRow(aRecord("pinned", clientId = client.id)) })
        facts.prepare(draft("""{"clientId":"${client.id}","text":"tenth"}"""))
    }

    @Test
    fun `the limit is not applied with the flag off or to an edit`() {
        `when`(world.reader.byClients(RecordTables.FACT, caller.firmId, listOf(client.id)))
            .thenReturn((1..12).map { world.rows.toRow(aRecord("pinned", clientId = client.id)) })
        facts.prepare(draft("""{"clientId":"${client.id}","text":"x"}"""))
        crm = true
        val before = aRecord("pinned", """{"clientId":"${client.id}"}""", clientId = client.id)
        facts.prepare(draft("""{"clientId":"${client.id}","text":"edited"}""", before))
    }
}
