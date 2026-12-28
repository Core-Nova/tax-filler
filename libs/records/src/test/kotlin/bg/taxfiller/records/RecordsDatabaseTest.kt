package bg.taxfiller.records

import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.authz.FirmContext
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.SingleConnectionDataSource
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.util.UUID

/**
 * The JDBC parts against the PostgreSQL of `pnpm infra:up`, in a throwaway schema of the filing database (the library
 * has no database of its own; any service role that may create a schema would do).
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RecordsDatabaseTest {
    private val schema = "records_test_" + System.nanoTime().toString(36)
    private val dataSource =
        SingleConnectionDataSource("jdbc:postgresql://localhost:5432/filing", "filing_svc", "dev-service", true)
    private val jdbc = JdbcClient.create(dataSource)
    private val tx = TransactionTemplate(DataSourceTransactionManager(dataSource))
    private val fixedAt = Instant.parse("2026-01-01T00:00:00Z")

    private val firmA = UUID.randomUUID()
    private val firmB = UUID.randomUUID()

    @BeforeAll
    fun createSchema() {
        jdbc.sql("create schema $schema").update()
        jdbc.sql("set search_path to $schema").update()
        RecordsSchema.TABLES
            .split(";")
            .filter { it.isNotBlank() }
            .forEach { jdbc.sql(it).update() }
        RecordsSchema.PORTAL_TABLES
            .split(";")
            .filter { it.isNotBlank() }
            .forEach { jdbc.sql(it).update() }
        RecordsSchema.ABSENCE_TABLES
            .split(";")
            .filter { it.isNotBlank() }
            .forEach { jdbc.sql(it).update() }
        (RecordsSchema.FIRM_TABLES + RecordsSchema.PORTAL_FIRM_TABLES + RecordsSchema.ABSENCE_FIRM_TABLES).forEach { table ->
            RecordsSchema
                .rowLevelSecurity(table)
                .split(";")
                .filter { it.isNotBlank() }
                .forEach { jdbc.sql(it).update() }
        }
    }

    @AfterAll
    fun dropSchema() {
        jdbc.sql("drop schema if exists $schema cascade").update()
        dataSource.destroy()
    }

    @Suppress("UNCHECKED_CAST")
    private fun <T> inFirm(
        firm: UUID,
        work: () -> T,
    ): T =
        tx.execute {
            FirmScope(jdbc).bind(firm)
            work()
        } as T

    @Test
    fun `an absence sends work to its cover until it is removed, and a late announcement does not bring it back`() {
        val access = AccessProjection(jdbc)
        val absences = AbsenceProjection(jdbc, access)
        val (anna, boris) = UUID.randomUUID() to UUID.randomUUID()
        val client = UUID.randomUUID()
        val now = Instant.parse("2026-12-14T10:00:00Z")
        val today = AbsenceCover.dayOf(now)
        val away = AnnouncedAbsence(UUID.randomUUID(), anna, today, today, boris)
        inFirm(firmA) {
            absences.absenceSet(firmA, away)
            absences.membershipKnown(firmA, anna, "anna")
            absences.coverFor(firmA, "anna", client, now) shouldBe null
            absences.membershipKnown(firmA, boris, "boris")
            absences.coverFor(firmA, "anna", client, now) shouldBe "boris"
            access.clientAccessChanged(firmA, client, restricted = true, members = setOf("anna"), at = null)
            absences.coverFor(firmA, "anna", client, now) shouldBe null
            absences.coverFor(firmA, "anna", null, now) shouldBe "boris"
            access.memberStatusChanged(firmA, "boris", active = false, at = null)
            absences.coverFor(firmA, "anna", null, now) shouldBe null
            access.memberStatusChanged(firmA, "boris", active = true, at = null)
        }
        inFirm(firmB) { absences.coverFor(firmA, "anna", null, now) } shouldBe null
        inFirm(firmA) {
            absences.absenceRemoved(firmA, away.absenceId, anna)
            absences.absenceRemoved(firmA, away.absenceId, anna)
            absences.absenceSet(firmA, away)
            absences.coverFor(firmA, "anna", null, now) shouldBe null
            val early = away.copy(absenceId = UUID.randomUUID())
            absences.absenceRemoved(firmA, early.absenceId, anna)
            absences.absenceSet(firmA, early)
            absences.coverFor(firmA, "anna", null, now) shouldBe null
        }
    }

    @Test
    fun `history pages newest first with a cursor, and names fields without values`() {
        val record = RecordRef(firmA, "job", UUID.randomUUID())
        val log = ActivityLog(jdbc)
        val start = Instant.parse("2026-12-01T10:00:00Z")
        inFirm(firmA) {
            log.add(record, HistoryLine(start, "m-1", HistoryKind.CREATED))
            log.add(record, HistoryLine(start.plusSeconds(1), "m-1", HistoryKind.EDITED, changes = listOf("dueDate", "title")))
            log.add(record, HistoryLine(start.plusSeconds(2), "m-2", HistoryKind.TRANSITION, "draft", "review", note = "Ready"))
        }
        val first = inFirm(firmA) { log.page(record, null, limit = 2) }
        first.items.map { it.kind } shouldContainExactly listOf(HistoryKind.TRANSITION, HistoryKind.EDITED)
        first.items[1].changes shouldContainExactly listOf("dueDate", "title")
        val second = inFirm(firmA) { log.page(record, first.nextCursor, limit = 2) }
        second.items.map { it.kind } shouldContainExactly listOf(HistoryKind.CREATED)
        second.nextCursor shouldBe null
    }

    @Test
    fun `row-level security shows one firm's rows only, and none with no firm bound`() {
        val record = RecordRef(firmA, "job", UUID.randomUUID())
        inFirm(firmA) { ActivityLog(jdbc).add(record, HistoryLine(fixedAt, "m-1", HistoryKind.CREATED)) }
        inFirm(firmB) { ActivityLog(jdbc).page(record, null).items }.shouldContainExactly(emptyList())
        tx.execute { ActivityLog(jdbc).page(record, null).items }!!.shouldContainExactly(emptyList())
        shouldThrow<Exception> { inFirm(firmB) { ActivityLog(jdbc).add(record, HistoryLine(fixedAt, "m-9", HistoryKind.EDITED)) } }
        inFirm(firmA) { ActivityLog(jdbc).page(record, null).items }.size shouldBe 1
    }

    @Test
    fun `an idempotency key returns the first answer, another body with it is refused`() {
        val store = IdempotencyStore(jdbc)
        val key = UUID.randomUUID()
        inFirm(firmA) {
            store.previous(firmA, key, "{\"a\":1}") shouldBe null
            store.remember(firmA, key, "{\"a\":1}", StoredAnswer(201, "{\"id\":\"x\"}"))
        }
        inFirm(firmA) { store.previous(firmA, key, "{\"a\":1}") } shouldBe StoredAnswer(201, "{\"id\":\"x\"}")
        shouldThrow<IdempotencyKeyReusedException> { inFirm(firmA) { store.previous(firmA, key, "{\"a\":2}") } }
        inFirm(firmB) { store.previous(firmB, key, "{\"a\":1}") } shouldBe null
    }

    @Test
    fun `the access projection answers who is deactivated and who may see a restricted client`() {
        val projection = AccessProjection(jdbc)
        val client = UUID.randomUUID()
        val job = Resource("job", "j-1", owner = null, firm = firmA.toString(), client = client.toString())
        inFirm(firmA) {
            projection.memberStatusChanged(firmA, "m-gone", active = false, at = null)
            projection.memberStatusChanged(firmA, "m-1", active = true, at = null)
            projection.clientAccessChanged(firmA, client, restricted = true, members = setOf("m-1"), at = null)
        }
        inFirm(firmA) { projection.of(Subject.Person("m-gone"), job) } shouldBe
            FirmContext(inactiveMembers = setOf("m-gone"), restrictedClients = mapOf(client.toString() to setOf("m-1")))
        inFirm(firmA) { projection.of(Subject.Person("m-1"), job).inactiveMembers } shouldBe emptySet()
        inFirm(firmA) { projection.of(Subject.Person("m-1"), job.copy(firm = null)) } shouldBe FirmContext()
    }

    @Test
    fun `scoped facts bind the record's firm, so the guard sees the projection outside a transaction`() {
        val projection = AccessProjection(jdbc)
        val client = UUID.randomUUID()
        val job = Resource("job", "j-2", owner = null, firm = firmA.toString(), client = client.toString())
        inFirm(firmA) { projection.clientAccessChanged(firmA, client, restricted = true, members = setOf("m-7"), at = null) }
        projection.of(Subject.Person("m-8"), job) shouldBe FirmContext()
        val scoped = FirmScopedFacts(projection, FirmScope(jdbc), tx)
        scoped.of(Subject.Person("m-8"), job).restrictedClients shouldBe mapOf(client.toString() to setOf("m-7"))
        scoped.of(Subject.Person("m-8"), job.copy(firm = firmB.toString())) shouldBe FirmContext()
        scoped.of(Subject.Person("m-8"), job.copy(firm = null)) shouldBe FirmContext()
    }

    @Test
    fun `the portal part answers a contact's rights on the record's client while the access is active`() {
        val projection = AccessProjection(jdbc, portal = true)
        val client = UUID.randomUUID()
        val access = UUID.randomUUID()
        val contact = Subject.Person("c-1", ws = firmA.toString(), wsRoles = setOf(PortalRights.CONTACT_ROLE))
        val job = Resource("job", "j-3", owner = null, firm = firmA.toString(), client = client.toString())
        val grant = PortalGrant(access, client, "c-1", setOf("sign", "upload"), emptySet(), active = true)
        inFirm(firmA) { projection.portalAccessChanged(firmA, grant, at = null) }
        inFirm(firmA) { projection.of(contact, job).portalAccess } shouldBe
            mapOf(
                "c-1" to
                    mapOf(
                        client.toString() to
                            setOf(Permission.PORTAL_READ, Permission.PORTAL_MESSAGE, Permission.PORTAL_SIGN, Permission.PORTAL_UPLOAD),
                    ),
            )
        inFirm(firmA) { projection.of(contact.copy(wsRoles = setOf("accountant")), job).portalAccess } shouldBe emptyMap()
        inFirm(firmA) { projection.of(contact, job.copy(client = UUID.randomUUID().toString())).portalAccess } shouldBe emptyMap()
        inFirm(firmB) { projection.of(contact, job.copy(firm = firmB.toString())).portalAccess } shouldBe emptyMap()
        inFirm(firmA) { AccessProjection(jdbc).of(contact, job).portalAccess } shouldBe emptyMap()
        inFirm(firmA) { projection.portalAccessChanged(firmA, grant.copy(active = false), at = null) }
        inFirm(firmA) { projection.of(contact, job).portalAccess } shouldBe emptyMap()
        shouldThrow<IllegalStateException> { inFirm(firmA) { AccessProjection(jdbc).portalAccessChanged(firmA, grant, at = null) } }
    }

    @Test
    fun `an event that comes late changes nothing, not even after the access was removed`() {
        val projection = AccessProjection(jdbc, portal = true)
        val client = UUID.randomUUID()
        val job = Resource("job", "j-4", owner = null, firm = firmA.toString(), client = client.toString())
        val contact = Subject.Person("c-9", ws = firmA.toString(), wsRoles = setOf(PortalRights.CONTACT_ROLE))
        val grant = PortalGrant(UUID.randomUUID(), client, "c-9", setOf("sign"), emptySet(), active = true)
        val older = fixedAt.minusSeconds(300)
        inFirm(firmA) {
            projection.clientAccessChanged(firmA, client, restricted = true, members = setOf("m-1"), at = fixedAt) shouldBe true
            projection.clientAccessChanged(firmA, client, restricted = false, members = emptySet(), at = older) shouldBe false
            projection.memberStatusChanged(firmA, "m-left", active = false, at = fixedAt) shouldBe true
            projection.memberStatusChanged(firmA, "m-left", active = true, at = older) shouldBe false
            projection.portalAccessChanged(firmA, grant.copy(active = false), at = fixedAt) shouldBe true
            projection.portalAccessChanged(firmA, grant, at = older) shouldBe false
        }
        val facts = inFirm(firmA) { projection.of(Subject.Person("m-left"), job) }
        facts.inactiveMembers shouldBe setOf("m-left")
        facts.restrictedClients shouldBe mapOf(client.toString() to setOf("m-1"))
        inFirm(firmA) { projection.of(contact, job).portalAccess } shouldBe emptyMap()
        inFirm(firmA) { projection.memberStatusChanged(firmA, "m-left", active = true, at = fixedAt.plusSeconds(1)) } shouldBe true
        inFirm(firmA) { projection.of(Subject.Person("m-left"), job).inactiveMembers } shouldBe emptySet()
    }

    @Test
    fun `the projection clock moves forward only, takes the same event again and is kept per firm`() {
        val clock = ProjectionClock(jdbc)
        inFirm(firmA) {
            clock.passed(firmA, "thing", "k", fixedAt) shouldBe false
            clock.advance(firmA, "thing", "k", fixedAt) shouldBe true
            clock.advance(firmA, "thing", "k", fixedAt) shouldBe true
            clock.advance(firmA, "thing", "k", fixedAt.minusMillis(1)) shouldBe false
            clock.passed(firmA, "thing", "k", fixedAt.minusMillis(1)) shouldBe true
            clock.passed(firmA, "thing", "k", fixedAt) shouldBe false
            clock.advance(firmA, "other", "k", fixedAt.minusMillis(1)) shouldBe true
        }
        inFirm(firmB) { clock.passed(firmB, "thing", "k", fixedAt.minusMillis(1)) } shouldBe false
    }
}
