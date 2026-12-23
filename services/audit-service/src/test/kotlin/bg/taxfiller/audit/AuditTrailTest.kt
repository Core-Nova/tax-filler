package bg.taxfiller.audit

import bg.taxfiller.audit.event.AuditConsumerLifecycle
import bg.taxfiller.audit.model.ChainProblem
import bg.taxfiller.audit.model.IngestOutcome
import bg.taxfiller.audit.repository.JdbcDecisionRecordRepository
import bg.taxfiller.audit.service.ChainVerificationService
import bg.taxfiller.audit.service.DecisionIngestService
import bg.taxfiller.audit.service.DecisionRecordService
import bg.taxfiller.audit.service.ErasureService
import bg.taxfiller.audit.service.HashChain
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.CatalogueRole
import bg.taxfiller.security.authz.DecisionContext
import bg.taxfiller.security.authz.DecisionInput
import bg.taxfiller.security.authz.DecisionMeta
import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecords
import bg.taxfiller.security.authz.Grant
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.security.authz.Subject
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong

/** Each test writes on a day of its own, so the chains of different tests never mix (rows cannot be deleted). */
private val nextDay = AtomicLong(LocalDate.of(2026, 1, 1).toEpochDay())

private fun freshDay(): LocalDate = LocalDate.ofEpochDay(nextDay.getAndIncrement())

@SpringBootTest(properties = ["taxfiller.audit.nats.enabled=false", "taxfiller.audit.jobs.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class AuditTrailTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var records: DecisionRecordService

    @Autowired lateinit var ingest: DecisionIngestService

    @Autowired lateinit var chains: ChainVerificationService

    @Autowired lateinit var repository: JdbcDecisionRecordRepository

    @Autowired lateinit var erasure: ErasureService

    @Autowired lateinit var jdbc: JdbcTemplate

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun on(day: LocalDate) {
        clock.now = day.atTime(12, 0).toInstant(java.time.ZoneOffset.UTC)
    }

    /** The database's own message (Spring wraps it). */
    private fun refused(sql: String): String =
        generateSequence<Throwable>(shouldThrow<Exception> { jdbc.execute(sql) }) { it.cause }.joinToString(" | ") { it.message ?: "" }

    @Test
    fun `records form a chain per day, idempotent on the decision id`() {
        val day = freshDay()
        on(day)
        val first = record(someone(), actor = someone())
        records.append(first) shouldBe IngestOutcome.STORED
        records.append(record(someone())) shouldBe IngestOutcome.STORED
        records.append(first) shouldBe IngestOutcome.DUPLICATE
        val rows = repository.page(day, 0, 10)
        rows.map { it.seq } shouldContainExactly listOf(1L, 2L)
        rows[0].prevHash shouldBe HashChain.GENESIS
        rows[1].prevHash shouldBe rows[0].hash
        rows[0].hash shouldBe HashChain.hash(HashChain.GENESIS, first)
        val report = chains.verify(day)
        report.ok shouldBe true
        report.records shouldBe 2
        report.lastHash shouldBe rows[1].hash
    }

    @Test
    fun `the consumer path stores a published payload and drops one without a usable schema version`() {
        on(freshDay())
        val sample = record(someone(), actor = someone())
        ingest.ingest(DecisionRecords.toJson(sample).toByteArray()) shouldBe IngestOutcome.STORED
        ingest.ingest(DecisionRecords.toJson(sample).toByteArray()) shouldBe IngestOutcome.DUPLICATE
        ingest.ingest(DecisionRecords.toJson(sample).replace("\"schemaVersion\":1", "\"schemaVersion\":0").toByteArray()) shouldBe null
        repository.exists(UUID.fromString(sample.decisionId)) shouldBe true
    }

    @Test
    fun `PV15b a record of a newer schema version with an unknown field is stored, with the fields this version knows`() {
        on(freshDay())
        val sample = record(someone(), actor = someone())
        ingest.ingest(FutureEvents.newer("audit.decision.v1", DecisionRecords.toJson(sample))) shouldBe IngestOutcome.STORED
        repository.exists(UUID.fromString(sample.decisionId)) shouldBe true
    }

    @Test
    fun `update, delete and truncate are refused by the database`() {
        val day = freshDay()
        on(day)
        records.append(record(someone()))
        refused("update decision_record set result = 'deny' where day = '$day'") shouldContain "append-only"
        refused("delete from decision_record where day = '$day'") shouldContain "append-only"
        refused("truncate decision_record") shouldContain "append-only"
        refused("select set_config('taxfiller.audit_purge', 'on', true); delete from decision_record where day = '$day'") shouldContain
            "append-only"
        chains.verify(day).records shouldBe 1
    }

    @Test
    fun `a row slipped in with a wrong hash or a broken link is found`() {
        val day = freshDay()
        on(day)
        records.append(record(someone()))
        val row = repository.page(day, 0, 1).single()
        repository.insert(row.copy(decisionId = UUID.randomUUID(), seq = 2, prevHash = row.hash, result = "allow", hash = "f".repeat(64)))
        val report = chains.verify(day)
        report.ok shouldBe false
        report.brokenAtSeq shouldBe 2
        report.problem shouldBe ChainProblem.HASH_MISMATCH

        val other = freshDay()
        on(other)
        records.append(record(someone()))
        val head = repository.page(other, 0, 1).single()
        repository.insert(head.copy(decisionId = UUID.randomUUID(), seq = 3, prevHash = head.hash))
        chains.verify(other).problem shouldBe ChainProblem.SEQ_GAP
    }

    @Test
    fun `retention purges only days before the legal floor`() {
        val old = LocalDate.of(2015, 3, 1)
        on(old)
        records.append(record(someone()))
        refused("select purge_decision_records(current_date)") shouldContain "retention period"
        jdbc.queryForObject("select purge_decision_records('2016-01-01')", Long::class.java) shouldBe 1L
        chains.verify(old).records shouldBe 0
    }

    @Test
    fun `a deleted account is noted once and its records stay`() {
        val subject = someone()
        on(freshDay())
        records.append(record(subject, actor = someone()))
        erasure.subjectDeleted(subject, Instant.parse("2026-11-29T10:00:00Z")) shouldBe true
        erasure.subjectDeleted(subject, Instant.parse("2026-11-29T10:00:00Z")) shouldBe false
        jdbc.queryForObject("select count(*) from decision_record where subject = ?", Long::class.java, subject) shouldBe 1L
    }

    @Test
    fun `PV15b user_deleted of a newer schema version with an unknown field notes the subject, once`() {
        val subject = UUID.randomUUID().toString()
        // the consumer's handler, as the lifecycle wires it; not started, so no connection is made
        val consumer = AuditConsumerLifecycle("nats://unused", ingest, erasure, json)
        val body = """{"eventId":"${UUID.randomUUID()}","occurredAt":"2026-11-29T10:00:00Z","userId":"$subject"}"""
        consumer.onUserDeleted(FutureEvents.newerEvent("user.deleted", body))
        erasure.subjectDeleted(subject, Instant.parse("2026-11-29T10:00:00Z")) shouldBe false
    }

    @Test
    fun `who saw my data lists others' actions on my records, newest first, paged, without my own`() {
        val me = someone()
        val accountant = someone()
        on(freshDay())
        records.append(record(me))
        records.append(record(me, actor = me))
        records.append(record(someone(), actor = accountant))
        val older = record(me, actor = accountant, time = "2026-11-29T08:00:00.000Z")
        val newer = record(me, actor = accountant, time = "2026-11-29T09:30:00.000Z")
        val refusal = record(me, actor = someone(), time = "2026-11-29T09:45:00.000Z", result = "deny")
        listOf(older, newer, refusal).forEach { records.append(it) }
        // a payload published before `owner` existed (no key at all) is still read and listed
        ingest.ingest(
            DecisionRecords
                .toJson(
                    record(me, actor = accountant, time = "2026-11-29T07:00:00.000Z"),
                ).replace("\"owner\":null,", "")
                .toByteArray(),
        )
        val token = tokens.user(me)

        val first = mvc.get("/v1/audit/me?limit=2") { header("Authorization", "Bearer $token") }
        first.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(2) }
            jsonPath("$.items[0].decisionId") { value(refusal.decisionId) }
            jsonPath("$.items[0].result") { value("deny") }
            jsonPath("$.items[0].actor.relationship") { doesNotExist() }
            jsonPath("$.items[1].decisionId") { value(newer.decisionId) }
            jsonPath("$.items[1].actor.relationship") { value("delegate") }
            jsonPath("$.items[1].actor.id") { value(accountant) }
            jsonPath("$.items[1].time") { value("2026-11-29T09:30:00.000Z") }
            jsonPath("$.items[1].permission") { value("case.read") }
            jsonPath("$.items[1].resourceType") { value("case") }
            jsonPath("$.items[1].resourceId") { doesNotExist() }
        }
        val cursor =
            com.jayway.jsonpath.JsonPath
                .read<String>(first.andReturn().response.contentAsString, "$.nextCursor")
        mvc.get("/v1/audit/me?limit=2&cursor=$cursor") { header("Authorization", "Bearer $token") }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(2) }
            jsonPath("$.items[0].decisionId") { value(older.decisionId) }
            jsonPath("$.items[1].time") { value("2026-11-29T07:00:00.000Z") }
            jsonPath("$.nextCursor") { value(null as Any?) }
        }
    }

    @Test
    fun `staff and services on my data are listed through owner, my own actions are not`() {
        val me = someone()
        val supporter = someone()
        on(freshDay())
        val staff = record(supporter, relationship = "staff", time = "2026-11-29T09:00:00.000Z").copy(bundle = "SUPPORT", owner = me)
        val service =
            record("taxfiller-filing-service", relationship = "service", time = "2026-11-29T08:00:00.000Z")
                .copy(bundle = "filing-service", owner = me)
        listOf(staff, service, record(me).copy(owner = me), record(someone()).copy(owner = someone())).forEach { records.append(it) }
        mvc.get("/v1/audit/me") { header("Authorization", "Bearer ${tokens.user(me)}") }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(2) }
            jsonPath("$.items[0].decisionId") { value(staff.decisionId) }
            jsonPath("$.items[0].actor.relationship") { value("staff") }
            jsonPath("$.items[0].actor.bundle") { value("SUPPORT") }
            jsonPath("$.items[0].actor.id") { value(supporter) }
            jsonPath("$.items[1].actor.relationship") { value("service") }
            jsonPath("$.items[1].actor.id") { value("taxfiller-filing-service") }
        }
        val stored = repository.page(LocalDate.ofInstant(clock.now, java.time.ZoneOffset.UTC), 0, 10)
        stored.first { it.decisionId.toString() == staff.decisionId }.owner shouldBe me
    }

    /** A record as a producer makes it (O02): the catalogue decides, DecisionRecords builds, the consumer stores the JSON. */
    private fun published(
        subject: Subject,
        permission: Permission,
        resource: Resource,
        service: String,
    ): DecisionRecord {
        val decision = CataloguePolicyDecider().decide(subject, permission, resource, DecisionContext(clock))
        val input = DecisionInput(subject, permission, resource, decision)
        val made = DecisionRecords.of(input, DecisionMeta(UUID.randomUUID(), clock.now, service))
        ingest.ingest(DecisionRecords.toJson(made).toByteArray()) shouldBe IngestOutcome.STORED
        return made
    }

    @Test
    fun `O02 a delegate's document read, a staff member on one account and a service reading contact points are each listed once`() {
        val me = someone()
        val accountant = someone()
        val supporter = someone()
        on(freshDay())
        val delegate = Subject.Person(me, actor = accountant, grant = Grant(someone(), setOf("documents:read"), setOf(2025), null))
        val support = Subject.Person(supporter, roles = setOf(CatalogueRole.SUPPORT), amr = setOf("pwd", "otp"), azp = "taxfiller-admin")
        val document = Resource("document", someone(), owner = me, taxYear = 2025)
        val read = published(delegate, Permission.DOCUMENT_READ, document, "document-service")
        val account = Resource(ResourceTypes.ACCOUNT, me, owner = me)
        val lock = published(support, Permission.ADMIN_USERS_READ, account, "identity-service")
        val contact = published(Subject.Service("notification-service"), Permission.ACCOUNT_CONTACT_READ, account, "identity-service")
        listOf(read, lock, contact).map { it.result } shouldContainExactly listOf("allow", "allow", "allow")
        mvc.get("/v1/audit/me") { header("Authorization", "Bearer ${tokens.user(me)}") }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(3) }
            jsonPath("$.items[?(@.decisionId == '${read.decisionId}')].actor.relationship") { value("delegate") }
            jsonPath("$.items[?(@.decisionId == '${read.decisionId}')].actor.id") { value(accountant) }
            jsonPath("$.items[?(@.decisionId == '${lock.decisionId}')].actor.relationship") { value("staff") }
            jsonPath("$.items[?(@.decisionId == '${lock.decisionId}')].actor.id") { value(supporter) }
            jsonPath("$.items[?(@.decisionId == '${contact.decisionId}')].actor.relationship") { value("service") }
            jsonPath("$.items[?(@.decisionId == '${contact.decisionId}')].actor.id") { value("taxfiller-notification-service") }
            jsonPath("$.items[?(@.decisionId == '${contact.decisionId}')].permission") { value("account.contact.read") }
        }
    }

    @Test
    fun `AX11 a partner sees every access to the firm's records, newest first, and no other firm's`() {
        val firm = someone()
        val accountant = someone()
        val partner = someone()
        on(freshDay())
        val older =
            record(
                accountant,
                relationship = "member",
                time = "2026-11-29T08:00:00.000Z",
            ).copy(bundle = "accountant", firmId = firm)
        val refusal = record(accountant, time = "2026-11-29T09:00:00.000Z", result = "deny").copy(firmId = firm)
        listOf(older, refusal, record(someone()).copy(firmId = someone()), record(accountant)).forEach { records.append(it) }
        // a payload published before `firmId` existed (no key at all) is still read, with no firm
        val legacy = record(accountant, relationship = "member", time = "2026-11-29T07:00:00.000Z")
        ingest.ingest(DecisionRecords.toJson(legacy).replace("\"firmId\":null,", "").toByteArray())
        val bearer = "Bearer ${tokens.member(partner, firm, listOf("partner"))}"

        mvc.get("/v1/audit/firm?limit=1") { header("Authorization", bearer) }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(1) }
            jsonPath("$.items[0].decisionId") { value(refusal.decisionId) }
            jsonPath("$.items[0].result") { value("deny") }
            jsonPath("$.items[0].actor.id") { value(accountant) }
            jsonPath("$.nextCursor") { exists() }
        }
        mvc.get("/v1/audit/firm") { header("Authorization", bearer) }.andExpect {
            status { isOk() }
            // the two records above, then the partner's own two reads (decided at the test clock, earlier)
            jsonPath("$.items.length()") { value(4) }
            jsonPath("$.items[1].decisionId") { value(older.decisionId) }
            jsonPath("$.items[1].actor.relationship") { value("member") }
            jsonPath("$.items[1].actor.bundle") { value("accountant") }
            jsonPath("$.items[2].permission") { value("audit.read.firm") }
            jsonPath("$.items[2].actor.id") { value(partner) }
        }
        val day = LocalDate.ofInstant(clock.now, java.time.ZoneOffset.UTC)
        val stored = repository.page(day, 0, 10)
        stored.first { it.decisionId.toString() == older.decisionId }.firmId shouldBe firm
        stored.first { it.decisionId.toString() == legacy.decisionId }.firmId shouldBe null
        chains.verify(day.toString()).ok shouldBe true
        // the partner's own reads (two pages) are recorded with the firm
        jdbc.queryForObject(
            "select count(*) from decision_record where subject = ? and permission = 'audit.read.firm' and firm_id = ?",
            Long::class.java,
            partner,
            firm,
        ) shouldBe 2L
    }

    @Test
    fun `AF28 the firm log filters by client, keeps the client on each entry and hashes it`() {
        val firm = someone()
        val client = someone()
        val accountant = someone()
        on(freshDay())
        val opened =
            record(accountant, relationship = "member", time = "2026-11-29T08:00:00.000Z")
                .copy(bundle = "accountant", firmId = firm, clientId = client)
        val otherClient = record(accountant, time = "2026-11-29T08:30:00.000Z").copy(firmId = firm, clientId = someone())
        val noClient = record(accountant, time = "2026-11-29T08:40:00.000Z").copy(firmId = firm)
        val otherFirm = record(accountant, time = "2026-11-29T08:50:00.000Z").copy(firmId = someone(), clientId = client)
        listOf(opened, otherClient, noClient, otherFirm).forEach { records.append(it) }
        // a client reference that is not a UUID is dropped on reading
        val typed = record(accountant, time = "2026-11-29T07:00:00.000Z").copy(firmId = firm)
        ingest.ingest(DecisionRecords.toJson(typed).replace("\"clientId\":null", "\"clientId\":\"ACME-1\"").toByteArray())
        val bearer = "Bearer ${tokens.member(someone(), firm, listOf("partner"))}"

        mvc.get("/v1/audit/firm?clientId=$client") { header("Authorization", bearer) }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(1) }
            jsonPath("$.items[0].decisionId") { value(opened.decisionId) }
            jsonPath("$.items[0].clientId") { value(client) }
        }
        mvc.get("/v1/audit/firm?clientId=${client.uppercase()}") { header("Authorization", bearer) }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(1) }
        }
        mvc.get("/v1/audit/firm?clientId=ACME-1") { header("Authorization", bearer) }.andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_client") }
        }
        val day = LocalDate.ofInstant(clock.now, java.time.ZoneOffset.UTC)
        val stored = repository.page(day, 0, 20)
        stored.first { it.decisionId.toString() == opened.decisionId }.clientId shouldBe client
        stored.first { it.decisionId.toString() == typed.decisionId }.clientId shouldBe null
        chains.verify(day.toString()).ok shouldBe true
    }

    private fun firmLogIds(
        bearer: String,
        query: String,
    ): List<String> {
        val body =
            mvc
                .get("/v1/audit/firm?$query") { header("Authorization", bearer) }
                .andReturn()
                .response.contentAsString
        return json.readTree(body)["items"].map { it["decisionId"].asText() }
    }

    @Test
    fun `AF04 the firm log filters by who acted, the permission, the result and a time range, over the whole log`() {
        val firm = someone()
        val ana = someone()
        val boris = someone()
        on(freshDay())
        val anaRead = record(ana, relationship = "member", time = "2026-11-29T08:00:00.000Z").copy(firmId = firm)
        val anaInvoice =
            record(ana, relationship = "member", time = "2026-11-29T09:00:00.000Z").copy(firmId = firm, permission = "invoice.read")
        val borisDenied = record(boris, time = "2026-11-29T10:00:00.000Z", result = "deny").copy(firmId = firm)
        val borisEarly = record(boris, relationship = "member", time = "2026-11-28T10:00:00.000Z").copy(firmId = firm)
        val otherFirm = record(ana, relationship = "member", time = "2026-11-29T08:30:00.000Z").copy(firmId = someone())
        listOf(anaRead, anaInvoice, borisDenied, borisEarly, otherFirm).forEach { records.append(it) }
        val bearer = "Bearer ${tokens.member(someone(), firm, listOf("partner"))}"
        val ids = { query: String -> firmLogIds(bearer, query) }

        ids("actorId=$ana") shouldBe listOf(anaInvoice.decisionId, anaRead.decisionId)
        ids("actorId=$ana&permission=invoice.read") shouldBe listOf(anaInvoice.decisionId)
        ids("result=deny") shouldBe listOf(borisDenied.decisionId)
        ids("actorId=$boris&from=2026-11-29T00:00:00Z") shouldBe listOf(borisDenied.decisionId)
        ids("actorId=$boris&to=2026-11-29T00:00:00Z") shouldBe listOf(borisEarly.decisionId)
        // paging keeps the filter
        ids("actorId=$ana&limit=1") shouldBe listOf(anaInvoice.decisionId)
        val refused =
            listOf(
                "result=maybe" to "invalid_result",
                "from=2026-11-29" to "invalid_period",
                "from=2026-11-29T10:00:00Z&to=2026-11-29T09:00:00Z" to "invalid_period",
                "actorId=${"x".repeat(101)}" to "invalid_filter",
            )
        for ((query, code) in refused) {
            mvc.get("/v1/audit/firm?$query") { header("Authorization", bearer) }.andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value(code) }
            }
        }
    }

    @Test
    fun `AC04 a ws without ws_roles is a solo workspace, not a firm - the firm log is not found`() {
        val solo = "Bearer ${tokens.member(someone(), someone(), emptyList())}"
        mvc.get("/v1/audit/firm") { header("Authorization", solo) }.andExpect { status { isNotFound() } }
        mvc.get("/v1/audit/firm") { header("Authorization", "Bearer ${tokens.user(someone())}") }.andExpect { status { isNotFound() } }
    }

    @Test
    fun `AX11 the firm's access log is for partners of the active firm only`() {
        val firm = someone()
        mvc
            .get("/v1/audit/firm") { header("Authorization", "Bearer ${tokens.member(someone(), firm, listOf("accountant"))}") }
            .andExpect { status { isForbidden() } }
        mvc.get("/v1/audit/firm") { header("Authorization", "Bearer ${tokens.user(someone())}") }.andExpect { status { isNotFound() } }
        mvc.get("/v1/audit/firm").andExpect { status { isUnauthorized() } }
        mvc
            .get(
                "/v1/audit/firm?limit=0",
            ) { header("Authorization", "Bearer ${tokens.member(someone(), firm, listOf("partner"))}") }
            .andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("invalid_limit") }
            }
    }

    @Test
    fun `the list needs a signed-in owner and valid paging`() {
        val me = someone()
        mvc.get("/v1/audit/me").andExpect { status { isUnauthorized() } }
        mvc.get("/v1/audit/me") { header("Authorization", "Bearer ${tokens.user(me)}") }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(0) }
        }
        val delegated = tokens.delegated(me, someone(), setOf("case:read"), setOf(2026))
        mvc.get("/v1/audit/me") { header("Authorization", "Bearer $delegated") }.andExpect { status { is4xxClientError() } }
        for (query in listOf("limit=0", "limit=101", "limit=x")) {
            mvc.get("/v1/audit/me?$query") { header("Authorization", "Bearer ${tokens.user(me)}") }.andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("invalid_limit") }
            }
        }
        mvc.get("/v1/audit/me?cursor=nope") { header("Authorization", "Bearer ${tokens.user(me)}") }.andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_cursor") }
        }
    }

    @Test
    fun `X18 the admin list shows what staff did, newest first, filtered by person and permission, for admins only`() {
        on(freshDay())
        val staff = someone()
        val owner = someone()
        val older =
            record(
                staff,
                relationship = "staff",
                time = "2026-11-29T08:00:00.000Z",
            ).copy(bundle = "ADMIN", permission = "admin.flags.write")
        val newer =
            record(staff, relationship = "staff", time = "2026-11-29T09:30:00.000Z").copy(bundle = "ADMIN", permission = "admin.users.read")
        val refusal = record(staff, result = "deny")
        listOf(older, newer, refusal, record(owner)).forEach { records.append(it) }
        val admin = "Bearer ${tokens.user(someone(), setOf(Role.TAX_USER, Role.ADMIN))}"

        mvc.get("/v1/audit/admin?staffId=$staff") { header("Authorization", admin) }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(2) }
            jsonPath("$.items[0].decisionId") { value(newer.decisionId) }
            jsonPath("$.items[1].decisionId") { value(older.decisionId) }
            jsonPath("$.items[0].actor.bundle") { value("ADMIN") }
            jsonPath("$.nextCursor") { value(null) }
        }
        mvc.get("/v1/audit/admin?staffId=$staff&permission=admin.flags.write") { header("Authorization", admin) }.andExpect {
            jsonPath("$.items.length()") { value(1) }
            jsonPath("$.items[0].decisionId") { value(older.decisionId) }
        }
        mvc.get("/v1/audit/admin?staffId=$staff&limit=1") { header("Authorization", admin) }.andExpect {
            jsonPath("$.items.length()") { value(1) }
            jsonPath("$.nextCursor") { exists() }
        }
        mvc.get("/v1/audit/admin?limit=0") { header("Authorization", admin) }.andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("invalid_limit") }
        }
        val support = "Bearer ${tokens.user(someone(), setOf(Role.TAX_USER, Role.SUPPORT))}"
        mvc.get("/v1/audit/admin") { header("Authorization", support) }.andExpect { status { isForbidden() } }
        mvc.get("/v1/audit/admin") { header("Authorization", "Bearer ${tokens.user(someone())}") }.andExpect { status { isForbidden() } }
        mvc.get("/v1/audit/admin").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `the chain check is for admins, and their read is itself recorded`() {
        val day = freshDay()
        on(day)
        records.append(record(someone()))
        mvc
            .get(
                "/v1/audit/chain/$day",
            ) { header("Authorization", "Bearer ${tokens.user(someone())}") }
            .andExpect { status { isForbidden() } }
        val admin = someone()
        val bearer = "Bearer ${tokens.user(admin, setOf(Role.TAX_USER, Role.ADMIN))}"
        mvc.get("/v1/audit/chain/$day") { header("Authorization", bearer) }.andExpect {
            status { isOk() }
            jsonPath("$.ok") { value(true) }
            jsonPath("$.day") { value(day.toString()) }
        }
        mvc
            .get("/v1/audit/chain/yesterday") { header("Authorization", bearer) }
            .andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("invalid_day") }
            }
        val own =
            jdbc.queryForObject(
                "select count(*) from decision_record where subject = ? and permission = 'audit.read.all' and service = 'audit-service'",
                Long::class.java,
                admin,
            )
        own shouldBe 2L
        chains.verify(day).records shouldBe 4
    }
}
