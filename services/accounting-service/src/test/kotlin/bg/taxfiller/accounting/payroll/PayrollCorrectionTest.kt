package bg.taxfiller.accounting.payroll

import bg.taxfiller.accounting.Member
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** A late change to a month that was filed: reopened with a reason, corrected against what was filed, nothing overwritten. */
class PayrollCorrectionTest : PayrollTestBase() {
    private fun filed(
        who: Member,
        second: Member,
        employer: Employer,
    ): String {
        val run = newRun(who, employer.entityId)
        closed(run.id, who, second)
        run(run.id, second, "filed", filing()).body!!["data"]["filedRevision"].asInt() shouldBe 1
        return run.id
    }

    private fun reopened(
        id: String,
        second: Member,
    ) {
        run(id, second, "open").status shouldBe 400
        run(id, second, "open", mapOf("reason" to "Закъснял болничен")).status shouldBe 200
    }

    @Test
    fun `a late unpaid leave corrects one row, leaves the others alone and shows the difference by account`() {
        val firm = newFirm()
        val who = accountant(firm)
        val second = accountant(firm)
        val employer = employer(who)
        val other = newPerson(who, employer.entityId, identifier(2))
        newContract(who, other.id, terms("1100.00"))
        val id = filed(who, second, employer)
        newAbsence(who, employer.contract.id, "UNPAID_REQUESTED", "2026-06-29", "2026-06-30").code shouldBe "payroll_month_locked"
        reopened(id, second)
        newAbsence(who, employer.contract.id, "UNPAID_REQUESTED", "2026-06-29", "2026-06-30").status shouldBe 201
        compute(id, who).status shouldBe 200
        val correction = get("payroll/runs/$id/declarations", who).body!!["correction"]
        correction["ofRevision"].asInt() shouldBe 1
        val row = correction["declaration1"].single()
        row["ref"].asText() shouldBe employer.contract.id
        row["fields"]["1"].asText() shouldBe "К"
        row["fields"]["5"].asText() shouldBe "******0001"
        row["fields"]["21"].asText() shouldBe "2000.00"
        correction["accounts"].single()["difference"].asText() shouldBe "-200.00"
        val asked = payrollEngine.declared.last()
        asked.activeContracts shouldBe null
        asked.entries.single().accepted!!["21"] shouldBe "2200.00"
        closed(id, who, second)
        get("payroll/runs/$id/snapshots", who).body!!["items"].map { it["totals"]["gross"].asText() } shouldContainExactly
            listOf("3100.00", "3300.00")
        val first = get("payroll/runs/$id/payslips/${employer.contract.id}?revision=1", who).body!!
        first["payslip"]["pay"]["totals"]["gross"].asText() shouldBe "2200.00"
        get("payroll/runs/$id/payslips?revision=3", who).status shouldBe 404
        val reopening = get("payroll/runs/$id/history", who).body!!["items"].first { it.path("from").asText() == "filed" }
        reopening["note"].asText() shouldBe "Закъснял болничен"
    }

    @Test
    fun `another number or kind of insured deletes the row that was filed and sends a new one`() {
        val firm = newFirm()
        val who = accountant(firm)
        val second = accountant(firm)
        val employer = employer(who)
        val id = filed(who, second, employer)
        reopened(id, second)
        val person = "payroll/people/${employer.person.id}"
        patch(person, who, employer.person.ifMatch(), mapOf("identifier" to identifier(5))).status shouldBe 200
        compute(id, who).status shouldBe 200
        val rows = get("payroll/runs/$id/declarations", who).body!!["correction"]["declaration1"]
        rows.map { "${it["fields"].path("1").asText("")} ${it["fields"]["5"].asText()}" } shouldContainExactlyInAnyOrder
            listOf("З ******0001", " ******0005")
        rows.map { it["ref"].asText() }.distinct().size shouldBe 2
    }

    @Test
    fun `a filed month that ends the same has nothing to send`() {
        val firm = newFirm()
        val who = accountant(firm)
        val second = accountant(firm)
        val id = filed(who, second, employer(who))
        reopened(id, second)
        compute(id, who).status shouldBe 200
        val correction = get("payroll/runs/$id/declarations", who).body!!["correction"]
        correction["declaration1"].size() shouldBe 0
        correction["accounts"].single()["difference"].asText() shouldBe "0.00"
    }
}
