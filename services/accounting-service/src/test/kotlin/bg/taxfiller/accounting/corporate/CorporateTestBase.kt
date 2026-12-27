package bg.taxfiller.accounting.corporate

import bg.taxfiller.accounting.AccountingTestBase
import bg.taxfiller.accounting.Answer
import bg.taxfiller.accounting.Member
import io.kotest.matchers.shouldBe

/** Short helpers for company tax years. Amounts are round and made up. */
abstract class CorporateTestBase : AccountingTestBase() {
    protected fun newYear(
        who: Member,
        entityId: String,
        taxYear: Int = 2026,
    ): Answer = create("corporate/years", who, mapOf("entityId" to entityId, "taxYear" to taxYear)).also { it.status shouldBe 201 }

    /** An open year of a new entity with a profile. */
    protected fun companyYear(
        who: Member,
        taxYear: Int = 2026,
    ): Answer = newYear(who, entity().also { newProfile(who, it) }, taxYear)

    protected fun enter(
        id: String,
        who: Member,
        patch: Map<String, Any?>,
    ): Answer = patch("corporate/years/$id", who, get("corporate/years/$id", who).ifMatch(), patch)

    protected fun statements(
        income: String = "1000.00",
        expenses: String = "400.00",
    ) = mapOf("statements" to mapOf("income" to income, "expenses" to expenses))

    protected fun compute(
        id: String,
        who: Member,
    ): Answer = post("corporate/years/$id/compute", who, emptyMap<String, Any>(), get("corporate/years/$id", who).ifMatch())

    /** Moves the year to [to] at its current version. */
    protected fun year(
        id: String,
        who: Member,
        to: String,
        input: Map<String, Any?> = emptyMap(),
    ): Answer = move("corporate/years/$id", who, get("corporate/years/$id", who).ifMatch(), to, input)

    /** A checked, approved and closed year: [who] checks, [second] does the rest. */
    protected fun closed(
        id: String,
        who: Member,
        second: Member,
    ): Answer {
        year(id, who, "checked").status shouldBe 200
        year(id, second, "approved").status shouldBe 200
        return year(id, second, "closed").also { it.status shouldBe 200 }
    }

    protected fun view(
        id: String,
        who: Member,
    ) = get("corporate/years/$id/view", who).body!!

    protected fun missing(
        id: String,
        who: Member,
    ): List<String> = view(id, who)["missing"].map { it["code"].asText() }

    protected fun asset(
        ref: String,
        fields: Map<String, Any?> = emptyMap(),
    ): Map<String, Any?> = mapOf("ref" to ref, "category" to "II", "taxValue" to "1000.00") + fields
}
