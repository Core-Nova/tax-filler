package bg.taxfiller.accounting.payroll

import bg.taxfiller.accounting.Member
import bg.taxfiller.accounting.crypto.FieldCipher
import bg.taxfiller.accounting.crypto.FieldKeys
import bg.taxfiller.accounting.entity.SealedRow
import bg.taxfiller.accounting.entity.SealedValue
import bg.taxfiller.accounting.repository.JdbcSealedContentRepository
import bg.taxfiller.accounting.service.FirmTransactions
import bg.taxfiller.accounting.service.SealedContentReseal
import bg.taxfiller.accounting.service.SealedRef
import bg.taxfiller.accounting.service.SealedValues
import bg.taxfiller.accounting.someone
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.security.envelope.KeyRing
import bg.taxfiller.security.rotation.ResealOutcome
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.comparables.shouldBeGreaterThan
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID
import javax.crypto.spec.SecretKeySpec

/** What protects the people in payroll: row-level security, sealing at rest, access records, restriction and erasure. */
class PayrollPrivacyTest : PayrollTestBase() {
    @Autowired lateinit var store: JdbcSealedContentRepository

    @Autowired lateinit var transactions: FirmTransactions

    private val tables =
        listOf("payroll_person", "payroll_contract", "payroll_absence", "payroll_civil_payment") +
            listOf("payroll_run", "payroll_run_input", "payroll_snapshot", "sealed_content")

    /** A closed month with one of every record. */
    private fun everything(
        who: Member,
        entityId: String = entity(),
    ): Pair<Employer, String> {
        val employer = employer(who, entityId)
        newAbsence(who, employer.contract.id, "SICK_BENEFIT", "2026-06-01", "2026-06-02").status shouldBe 201
        val payment = mapOf("personId" to employer.person.id, "kind" to "CIVIL", "amount" to "500.00", "paidOn" to "2026-06-30")
        create("payroll/civil-payments", who, payment).status shouldBe 201
        val run = newRun(who, employer.entityId)
        put("payroll/runs/${run.id}/inputs/${employer.contract.id}", who, mapOf("hoursWorked" to 160), run.ifMatch()).status shouldBe 200
        closed(run.id, who, accountant(who.firm))
        return employer to run.id
    }

    @Test
    fun `row-level security shows payroll only to the firm that is bound`() {
        val who = accountant(newFirm())
        everything(who)
        tables.forEach { table ->
            count(table, who.firm) shouldBeGreaterThan 0
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
        }
        inFirm(newFirm()) { jdbc.sql("update payroll_run set status = 'open'").update() } shouldBe 0
    }

    @Test
    fun `identifiers, absences, payslips and declarations are not readable in the database`() {
        val who = accountant(newFirm())
        everything(who)
        val rows =
            inFirm(who.firm) {
                tables.flatMap { jdbc.sql("select t::text from $it t").query(String::class.java).list() } +
                    jdbc.sql("select t::text from record_activity t").query(String::class.java).list() +
                    jdbc.sql("select t::text from outbox_event t").query(String::class.java).list()
            }
        rows.forEach { row ->
            row shouldNotContain identifier(1)
            row shouldNotContain "SICK_BENEFIT"
            row shouldNotContain "reducedCapacity"
            row shouldNotContain "BASIC"
        }
    }

    @Test
    fun `reading one payslip leaves a record that names whose it was`() {
        val firm = newFirm()
        val who = accountant(firm)
        val (employer, run) = everything(who)
        val reader = partner(firm)
        get("payroll/runs/$run/payslips/${employer.contract.id}", reader).status shouldBe 200
        val decisions = outboxWhere(AuditEvents.DECISION, "resourceId", employer.person.id).filter { it.toString().contains(reader.sub) }
        decisions.map { it["resourceType"].asText() } shouldContain "payroll_person"
        get("payroll/runs/$run/payslips/${someone()}", reader).status shouldBe 404
    }

    @Test
    fun `another firm and people not assigned to a restricted client find nothing`() {
        val firm = newFirm()
        val who = accountant(firm)
        val client = someone()
        val (employer, run) = everything(who, entity(client))
        restrict(firm, client, who.sub)
        val paths =
            listOf("payroll/people/${employer.person.id}", "payroll/contracts/${employer.contract.id}", "payroll/runs/$run") +
                listOf("payroll/runs/$run/view", "payroll/runs/$run/payslips/${employer.contract.id}", "payroll/runs/$run/declarations")
        listOf(accountant(firm), accountant(newFirm())).forEach { other ->
            paths.forEach { get(it, other).status shouldBe 404 }
            listOf("people", "contracts", "absences", "civil-payments", "runs").forEach {
                get("payroll/$it", other).body!!["items"].size() shouldBe 0
            }
            create("payroll/runs", other, mapOf("entityId" to employer.entityId, "period" to "2026-08")).status shouldBe
                if (other.firm == firm) 404 else 400
        }
        paths.forEach { get(it, who).status shouldBe 200 }
    }

    @Test
    fun `an erasure removes the books after ten years and payroll only after fifty`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = someone()
        val (employer, _) = everything(partner, entity(client))
        val path = "accounting-profiles/${employer.profileId}/erasure"
        clientStatus(firm, client, "former", "2026-12-10T10:00:00Z")
        val dry = post(path, partner, emptyMap<String, Any>()).body!!
        dry["keepUntil"].asText() shouldBe "2036-12-31"
        dry["payroll"]["keepUntil"].asText() shouldBe "2076-12-31"
        dry["payroll"]["people"].asInt() shouldBe 1
        post(path, partner, mapOf("dryRun" to false)).code shouldBe "retention_running"
        // the client left long ago and the last month is moved to 2012: the books are over, payroll is not
        inFirm(firm) {
            jdbc.sql("update client_status set since = '2013-01-10T10:00:00Z'").update()
            jdbc.sql("update payroll_run set period = '2012-06', data = jsonb_set(data, '{month}', '\"2012-06\"')").update()
            jdbc.sql("update payroll_civil_payment set data = jsonb_set(data, '{paidOn}', '\"2012-06-30\"')").update()
            jdbc.sql("update payroll_contract set data = data || '{\"startedOn\":\"2012-01-01\",\"endedOn\":\"2012-12-31\"}'").update()
        }
        val books = post(path, partner, mapOf("dryRun" to false)).body!!
        books["payroll"]["erased"].asBoolean() shouldBe false
        get("accounting-profiles/${employer.profileId}", partner).status shouldBe 200
        count("payroll_run", firm) shouldBe 1
        inFirm(firm) {
            jdbc.sql("update client_status set since = '1970-01-10T10:00:00Z'").update()
            jdbc.sql("update payroll_run set period = '1970-06'").update()
            jdbc.sql("update payroll_civil_payment set data = jsonb_set(data, '{paidOn}', '\"1970-06-30\"')").update()
            jdbc.sql("update payroll_contract set data = data || '{\"startedOn\":\"1970-01-01\",\"endedOn\":\"1970-12-31\"}'").update()
        }
        post(path, partner, mapOf("dryRun" to false)).body!!["payroll"]["erased"].asBoolean() shouldBe true
        tables.forEach { count(it, firm) shouldBe 0 }
        get("accounting-profiles/${employer.profileId}", partner).status shouldBe 404
    }

    @Test
    fun `the re-seal job moves every sealed row to the active key and what it held stays readable`() {
        val who = accountant(newFirm())
        val (employer, _) = everything(who)
        val firm = UUID.fromString(who.firm)
        val old = FieldKeys.ring("", "", "http://localhost")
        val new = SecretKeySpec(ByteArray(KEY_BYTES) { 7 }, "AES")
        val both = FieldCipher(KeyRing(mapOf(old.activeId to old.activeKey(), NEXT to new), NEXT))
        val job = SealedContentReseal(store, both, transactions)
        val mine = job.due(NEXT, SealedRow(firm, "", UUID(0L, 0L), SealedValue("", "")), LIMIT).filter { it.firmId == firm }
        mine.size shouldBe count("sealed_content", who.firm)
        mine.forEach { job.reseal(it, NEXT) shouldBe ResealOutcome.RESEALED }
        // a row somebody changed after it was read is left for the next batch
        job.reseal(mine.first(), NEXT) shouldBe ResealOutcome.CHANGED
        (job.usage().getValue(NEXT) >= mine.size) shouldBe true
        val onlyNew = SealedValues(store, FieldCipher(KeyRing(mapOf(NEXT to new), NEXT)), json)
        val person = SealedRef(firm, "payroll_person", UUID.fromString(employer.person.id))
        val opened = transactions.inFirm(firm) { onlyNew.find(person, JsonNode::class.java) }
        opened!!["identifier"].asText() shouldBe identifier(1)
        SealedContentReseal(
            store,
            FieldCipher(KeyRing(mapOf("other" to new), "other")),
            transactions,
        ).reseal(mine.first(), "other") shouldBe
            ResealOutcome.UNREADABLE
    }

    private companion object {
        const val LIMIT = 10_000
        const val KEY_BYTES = 32
        const val NEXT = "next"
    }
}
