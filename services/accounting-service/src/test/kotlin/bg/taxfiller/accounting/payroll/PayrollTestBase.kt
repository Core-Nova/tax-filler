package bg.taxfiller.accounting.payroll

import bg.taxfiller.accounting.AccountingTestBase
import bg.taxfiller.accounting.Answer
import bg.taxfiller.accounting.Member
import io.kotest.matchers.shouldBe

/** An employer with one person on one contract, as most payroll tests need it. */
data class Employer(
    val entityId: String,
    val profileId: String,
    val person: Answer,
    val contract: Answer,
)

/** Short helpers for the payroll records. People are made up; an identifier is zeros and a last digit, no real scheme's. */
abstract class PayrollTestBase : AccountingTestBase() {
    protected fun newPerson(
        who: Member,
        entityId: String,
        identifier: String? = identifier(1),
        fields: Map<String, Any?> = emptyMap(),
    ): Answer = create("payroll/people", who, person(identifier) + ("entityId" to entityId) + fields).also { it.status shouldBe 201 }

    protected fun person(identifier: String?): Map<String, Any?> =
        mapOf("firstName" to "Примерна", "lastName" to "Личност", "birthGroup" to "AFTER_1959") +
            if (identifier == null) emptyMap() else mapOf("identifier" to identifier, "identifierKind" to "revenue_number")

    /** Ten digits that name nobody. */
    protected fun identifier(last: Int): String = "000000000$last"

    protected fun terms(
        basicPay: String = "2200.00",
        from: String = "2026-01-01",
        fields: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> = mapOf("from" to from, "basicPay" to basicPay, "insuredKind" to "01") + fields

    protected fun newContract(
        who: Member,
        personId: String,
        terms: Map<String, Any?> = terms(),
        fields: Map<String, Any?> = emptyMap(),
    ): Answer {
        val body = mapOf("personId" to personId, "number" to "1/2026", "startedOn" to "2026-01-01", "terms" to listOf(terms))
        return create("payroll/contracts", who, body + fields).also { it.status shouldBe 201 }
    }

    protected fun newAbsence(
        who: Member,
        contractId: String,
        kind: String,
        from: String,
        to: String,
    ): Answer = create("payroll/absences", who, mapOf("contractId" to contractId, "kind" to kind, "from" to from, "to" to to))

    protected fun employer(
        who: Member,
        entityId: String = entity(),
        terms: Map<String, Any?> = terms(),
    ): Employer {
        val profile = newProfile(who, entityId)
        val person = newPerson(who, entityId)
        return Employer(entityId, profile.id, person, newContract(who, person.id, terms))
    }

    protected fun newRun(
        who: Member,
        entityId: String,
        month: String = "2026-06",
    ): Answer = create("payroll/runs", who, mapOf("entityId" to entityId, "period" to month)).also { it.status shouldBe 201 }

    /** Moves the payroll month to [to] at its current version. */
    protected fun run(
        id: String,
        who: Member,
        to: String,
        input: Map<String, Any?> = emptyMap(),
    ): Answer = move("payroll/runs/$id", who, get("payroll/runs/$id", who).ifMatch(), to, input)

    protected fun compute(
        id: String,
        who: Member,
    ): Answer = post("payroll/runs/$id/compute", who, emptyMap<String, Any>(), get("payroll/runs/$id", who).ifMatch())

    /** A checked, approved and closed month: [who] checks, [second] does the rest. */
    protected fun closed(
        id: String,
        who: Member,
        second: Member,
    ): Answer {
        run(id, who, "checked").status shouldBe 200
        run(id, second, "approved").status shouldBe 200
        return run(id, second, "closed").also { it.status shouldBe 200 }
    }

    protected fun filing(number: String = "24000000000") = mapOf("incomingNumber" to number, "filedOn" to "2026-07-20")
}
