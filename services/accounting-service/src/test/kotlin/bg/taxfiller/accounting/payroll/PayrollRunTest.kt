package bg.taxfiller.accounting.payroll

import bg.taxfiller.accounting.FakePayrollEngine
import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.messaging.AccountingEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.math.BigDecimal

/** A payroll month from the first entry to the filing: what is asked of tax-engine, who may do what, what is kept. */
class PayrollRunTest : PayrollTestBase() {
    private fun totals(id: String) =
        { who: bg.taxfiller.accounting.Member -> get("payroll/runs/$id", who).body!!["data"]["computed"]["totals"] }

    @Test
    fun `a month without people or numbers says what is missing`() {
        val who = accountant(newFirm())
        val entity = entity().also { newProfile(who, it) }
        val run = newRun(who, entity)
        compute(run.id, who).body!!["missing"].map { it.asText() } shouldContainExactly listOf("no_people")
        newContract(who, newPerson(who, entity, null).id)
        get("payroll/runs/${run.id}/view", who).body!!["missing"].map { it["code"].asText() } shouldContainExactly
            listOf("person_identifier")
        val refused = compute(run.id, who)
        refused.status shouldBe 422
        refused.code shouldBe "period_incomplete"
        get("payroll/runs/${run.id}/payslips", who).code shouldBe "payroll_not_computed"
        create("payroll/runs", who, mapOf("entityId" to entity, "period" to "2026-06")).code shouldBe "duplicate"
    }

    @Test
    fun `a month is computed with its terms, absences and entered numbers, and adds up`() {
        val who = accountant(newFirm())
        val employer = employer(who)
        newAbsence(who, employer.contract.id, "UNPAID_REQUESTED", "2026-06-05", "2026-06-08").status shouldBe 201
        val run = newRun(who, employer.entityId)
        val input =
            mapOf(
                "items" to listOf(mapOf("kind" to "BONUS", "amount" to "100.00")),
                "deductions" to listOf(mapOf("kind" to "ADVANCE", "amount" to "50.00", "consent" to true)),
            )
        put("payroll/runs/${run.id}/inputs/${employer.contract.id}", who, input, run.ifMatch()).status shouldBe 200
        val computed = compute(run.id, who)
        computed.status shouldBe 200
        // 22 working days less Friday and Monday: 20 x 100.00 and the bonus
        val totals = computed.body!!["data"]["computed"]["totals"]
        totals["gross"].asText() shouldBe "2100.00"
        totals["net"].asText() shouldBe "1840.00"
        totals["accounts"][0]["amount"].asText() shouldBe "2100.00"
        val asked = payrollEngine.pays.first()
        asked.absences.single().kind shouldBe "UNPAID_REQUESTED"
        asked.absences.single().days shouldBe 2
        val slips = get("payroll/runs/${run.id}/payslips", who).body!!["items"]
        slips.single()["personName"].asText() shouldBe "Примерна Личност"
        val slip = get("payroll/runs/${run.id}/payslips/${employer.contract.id}", who).body!!
        slip["payslip"]["pay"]["lines"][0]["amount"].asText() shouldBe "2000.00"
        slip.toString() shouldNotContain identifier(1)
        val entered = get("payroll/runs/${run.id}/inputs", who).body!!["items"].single()
        entered["entered"].asBoolean() shouldBe true
        entered["input"]["deductions"][0]["consent"].asBoolean() shouldBe true
    }

    @Test
    fun `a raise in the middle of the month weighs both pays by the days worked and shows both parts`() {
        val who = accountant(newFirm())
        val employer = employer(who)
        val raise = mapOf("from" to "2026-06-15", "changes" to mapOf("basicPay" to "2640.00"))
        post("payroll/contracts/${employer.contract.id}/amendments", who, raise, employer.contract.ifMatch()).status shouldBe 200
        val run = newRun(who, employer.entityId)
        compute(run.id, who).status shouldBe 200
        // 10 days at 2200.00 and 12 at 2640.00
        payrollEngine.pays
            .first()
            .terms.basicPay shouldBe BigDecimal("2440.00")
        val parts = get("payroll/runs/${run.id}/payslips/${employer.contract.id}", who).body!!["payslip"]["parts"]
        parts.map { "${it["from"].asText()} ${it["basicPay"].asText()} ${it["workedDays"].asInt()}" } shouldContainExactly
            listOf("2026-06-01 2200.00 10", "2026-06-15 2640.00 12")
        // the month before still has the old terms, the one after only the new ones
        compute(newRun(who, employer.entityId, "2026-05").id, who).status shouldBe 200
        compute(newRun(who, employer.entityId, "2026-07").id, who).status shouldBe 200
        payrollEngine.pays.map { it.month.monthValue to it.terms.basicPay.toPlainString() }.distinct() shouldContainExactly
            listOf(6 to "2440.00", 5 to "2200.00", 7 to "2640.00")
    }

    @Test
    fun `shorter hours inside a month are not guessed at`() {
        val who = accountant(newFirm())
        val employer = employer(who)
        val shorter = mapOf("from" to "2026-06-15", "changes" to mapOf("agreedDailyHours" to "4"))
        post("payroll/contracts/${employer.contract.id}/amendments", who, shorter, employer.contract.ifMatch()).status shouldBe 200
        val run = newRun(who, employer.entityId)
        compute(run.id, who).body!!["missing"].map { it.asText() } shouldContainExactly listOf("terms_changed_mid_month")
        val july = newRun(who, employer.entityId, "2026-07")
        compute(july.id, who).status shouldBe 200
        payrollEngine.pays
            .first()
            .terms.agreedDailyHours shouldBe BigDecimal("4")
    }

    @Test
    fun `a part-time second contract and a civil payment get what the main contract left of the cap`() {
        val who = accountant(newFirm())
        val employer = employer(who, terms = terms("3300.00"))
        val part = mapOf("agreedDailyHours" to "4", "seniorityFrom" to "2020-06-02")
        val second = newContract(who, employer.person.id, terms("1100.00", fields = part), mapOf("main" to false, "number" to "2/2026"))
        val payment = mapOf("personId" to employer.person.id, "kind" to "CIVIL", "amount" to "500.00", "paidOn" to "2026-06-30")
        create("payroll/civil-payments", who, payment).status shouldBe 201
        val run = newRun(who, employer.entityId)
        compute(run.id, who).status shouldBe 200
        val (main, other) = payrollEngine.pays.take(2)
        main.main shouldBe true
        main.earlierInsurable shouldBe BigDecimal.ZERO
        other.main shouldBe false
        other.earlierInsurable shouldBe BigDecimal("3300.00")
        other.terms.agreedDailyHours shouldBe BigDecimal("4")
        // five full years on the first day of the month, one day short of six
        other.seniorityYears shouldBe 5
        val civil = payrollEngine.civils.first()
        civil.insuredElsewhere shouldBe true
        civil.earlierInsurable shouldBe BigDecimal("4000.00")
        get("payroll/runs/${run.id}/payslips/${second.id}", who).status shouldBe 200
        totals(run.id)(who)["people"].asInt() shouldBe 1
        payrollEngine.declared
            .first()
            .activeContracts!!
            .size shouldBe 3
    }

    @Test
    fun `a second person approves before a close, and the close keeps what was approved`() {
        val firm = newFirm()
        val who = accountant(firm)
        val second = accountant(firm)
        val employer = employer(who)
        val run = newRun(who, employer.entityId)
        run(run.id, who, "checked").status shouldBe 200
        run(run.id, who, "approved").code shouldBe "reviewer_must_differ"
        run(run.id, second, "closed").code shouldBe "approval_required"
        run(run.id, second, "approved").status shouldBe 200
        // tax-engine is not asked again: a close never computes something nobody saw
        payrollEngine.failWith = EngineUnavailableException()
        val closed = run(run.id, second, "closed")
        closed.status shouldBe 200
        closed.body!!["lock"]["reason"].asText() shouldBe "payroll_run_closed"
        val kept = get("payroll/runs/${run.id}/snapshots", who).body!!["items"].single()
        kept["revision"].asInt() shouldBe 1
        kept["packVersion"].asText() shouldBe "2026.1"
        kept["checksum"].asText().length shouldBe 64
        kept["closedBy"].asText() shouldBe second.sub
        get("payroll/runs/${run.id}/view", who).body!!["snapshotRevision"].asInt() shouldBe 1
        val events = outboxWhere(AccountingEvents.PAYROLL_RUN_STATUS_CHANGED, "payrollRunId", run.id)
        events.map { it["to"].asText() } shouldContainExactly listOf("checked", "approved", "closed")
        historyMoves("payroll/runs/${run.id}", who).filter { it != "-" } shouldContainExactly listOf("closed", "approved", "checked")
    }

    @Test
    fun `the declarations are checked data without a file, and nobody's number is in them`() {
        val firm = newFirm()
        val who = accountant(firm)
        val run = newRun(who, employer(who).entityId)
        compute(run.id, who).status shouldBe 200
        val answer = get("payroll/runs/${run.id}/declarations", who).body!!
        answer["declarations"]["fileAvailable"].asBoolean() shouldBe false
        answer["declarations"]["fileNote"]["bg"].asText() shouldBe "Текст"
        answer["declarations"]["declaration1"][0]["fields"]["5"].asText() shouldBe "******0001"
        answer["declarations"]["declaration1"][0]["fields"]["7"].asText() shouldBe "П"
        answer["declarations"]["declaration6"][0]["amounts"]["10"].asText() shouldBe "2200.00"
        answer.toString() shouldNotContain identifier(1)
        payrollEngine.declared
            .first()
            .entries
            .single()
            .person.identifier shouldBe identifier(1)
    }

    @Test
    fun `a blocking finding keeps the month open, and its computation can still be read`() {
        val who = accountant(newFirm())
        val run = newRun(who, employer(who, terms = terms(fields = mapOf("insuredKind" to FakePayrollEngine.BLOCKED_KIND))).entityId)
        compute(run.id, who).body!!["data"]["computed"]["blocked"].asBoolean() shouldBe true
        val refused = run(run.id, who, "checked")
        refused.status shouldBe 422
        refused.code shouldBe "payroll_blocked"
        refused.body!!["findings"].map { it.asText() } shouldContainExactly listOf(FakePayrollEngine.BLOCKING_CODE)
        get("payroll/runs/${run.id}/view", who).body!!["findings"].size() shouldBe 1
    }

    @Test
    fun `without tax-engine nothing is computed, but the last result can be read`() {
        val who = accountant(newFirm())
        val employer = employer(who)
        val run = newRun(who, employer.entityId)
        payrollEngine.failWith = EngineUnavailableException()
        compute(run.id, who).code shouldBe "engine_unavailable"
        payrollEngine.failWith = null
        compute(run.id, who).status shouldBe 200
        payrollEngine.failWith = EngineUnavailableException()
        run(run.id, who, "checked").status shouldBe 503
        get("payroll/runs/${run.id}/view", who).body!!["payslips"].size() shouldBe 1
        payrollEngine.failWith = null
        payrollEngine.checksum = "another-pack"
        compute(run.id, who).code shouldBe "engine_unavailable"
    }

    @Test
    fun `a change makes the result stale, and one during the computation stops it`() {
        val who = accountant(newFirm())
        val employer = employer(who)
        val run = newRun(who, employer.entityId)
        compute(run.id, who).status shouldBe 200
        get("payroll/runs/${run.id}/view", who).body!!["stale"].asBoolean() shouldBe false
        newAbsence(who, employer.contract.id, "UNPAID_REQUESTED", "2026-06-01", "2026-06-01").status shouldBe 201
        get("payroll/runs/${run.id}/view", who).body!!["stale"].asBoolean() shouldBe true
        payrollEngine.beforeAnswer = {
            payrollEngine.beforeAnswer = {}
            newAbsence(who, employer.contract.id, "UNPAID_REQUESTED", "2026-06-02", "2026-06-02").status shouldBe 201
        }
        run(run.id, who, "checked").code shouldBe "entries_changed"
        run(run.id, who, "checked").status shouldBe 200
    }

    @Test
    fun `a checked month holds what it was made from, other months stay free`() {
        val who = accountant(newFirm())
        val employer = employer(who)
        val run = newRun(who, employer.entityId)
        run(run.id, who, "checked").status shouldBe 200
        val locked = newAbsence(who, employer.contract.id, "UNPAID_REQUESTED", "2026-06-29", "2026-07-02")
        locked.code shouldBe "payroll_month_locked"
        locked.body!!["months"].map { it.asText() } shouldContainExactly listOf("2026-06")
        newAbsence(who, employer.contract.id, "UNPAID_REQUESTED", "2026-07-01", "2026-07-02").status shouldBe 201
        val path = "payroll/contracts/${employer.contract.id}"
        val fromJune = mapOf("from" to "2026-06-15", "changes" to mapOf("basicPay" to "2300.00"))
        post("$path/amendments", who, fromJune, employer.contract.ifMatch()).code shouldBe "payroll_month_locked"
        post("$path/amendments", who, fromJune + ("from" to "2026-07-01"), employer.contract.ifMatch()).status shouldBe 200
        put(
            "payroll/runs/${run.id}/inputs/${employer.contract.id}",
            who,
            emptyMap<String, Any>(),
            get("payroll/runs/${run.id}", who).ifMatch(),
        ).code shouldBe "record_locked"
        run(run.id, who, "open").status shouldBe 200
        newAbsence(who, employer.contract.id, "UNPAID_REQUESTED", "2026-06-29", "2026-06-30").status shouldBe 201
    }

    @Test
    fun `an approval does not stand when the person was changed after the check`() {
        val firm = newFirm()
        val who = accountant(firm)
        val employer = employer(who)
        val run = newRun(who, employer.entityId)
        run(run.id, who, "checked").status shouldBe 200
        patch("payroll/people/${employer.person.id}", who, employer.person.ifMatch(), mapOf("reducedCapacity" to true)).status shouldBe 200
        run(run.id, accountant(firm), "approved").code shouldBe "entries_changed"
    }

    @Test
    fun `a month opened by mistake is deleted with what was entered, one that was closed is not`() {
        val firm = newFirm()
        val who = accountant(firm)
        val employer = employer(who)
        val run = newRun(who, employer.entityId)
        put("payroll/runs/${run.id}/inputs/${employer.contract.id}", who, mapOf("hoursWorked" to 8), run.ifMatch()).status shouldBe 200
        compute(run.id, who).status shouldBe 200
        delete("payroll/runs/${run.id}", who, get("payroll/runs/${run.id}", who).ifMatch()).status shouldBe 204
        count("payroll_run_input", firm) shouldBe 0
        count("sealed_content", firm) shouldBe 1
        val other = newRun(who, employer.entityId)
        closed(other.id, who, accountant(firm))
        run(other.id, who, "open", mapOf("reason" to "Пропусната премия")).status shouldBe 200
        delete("payroll/runs/${other.id}", who, get("payroll/runs/${other.id}", who).ifMatch()).code shouldBe "delete_not_allowed"
    }

    @Test
    fun `the figures of the month go to declaration 6`() {
        val who = accountant(newFirm())
        val run = newRun(who, employer(who).entityId)
        val figures = mapOf("paidIn" to "2026-07", "taxPaid" to listOf(mapOf("month" to "2026-07", "withheld" to "10.00")))
        patch("payroll/runs/${run.id}", who, run.ifMatch(), figures).status shouldBe 200
        compute(run.id, who).status shouldBe 200
        payrollEngine.declared
            .first()
            .figures.paidIn
            .toString() shouldBe "2026-07"
        val early = patch("payroll/runs/${run.id}", who, get("payroll/runs/${run.id}", who).ifMatch(), mapOf("paidIn" to "2026-05"))
        early.body!!["errors"][0]["code"].asText() shouldBe "before_month"
    }
}
