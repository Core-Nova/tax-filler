package bg.taxfiller.accounting

import bg.taxfiller.accounting.service.RecordKindCatalogue
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** `GET /v1/record-kinds` serves each kind's lifecycle as the code enforces it. */
class RecordKindsTest : AccountingTestBase() {
    @Test
    fun `any member reads the statuses and moves of the record kinds`() {
        val answer = get("record-kinds", member(newFirm(), "read-only"))
        answer.status shouldBe 200
        val kinds = answer.body!!["kinds"]
        kinds.map { it["type"].asText() } shouldContainExactly
            listOf("accounting_profile", "vat_period", "vat_entry", "payroll_person", "payroll_contract", "payroll_absence") +
            listOf("payroll_civil_payment", "payroll_run", "book_account", "journal_entry", "bank_movement", "fixed_asset") +
            listOf("book_month", "book_year", "corporate_year")
        val period = kinds.first { it["type"].asText() == "vat_period" }
        period["initialStatus"].asText() shouldBe "open"
        period["transitions"].map { it["key"].asText() } shouldContainExactly
            listOf("check", "back_to_open", "approve", "close", "file", "reopen")
        period["transitions"].first { it["key"].asText() == "reopen" }["input"].map { it.asText() } shouldContainExactly listOf("reason")
    }

    @Test
    fun `every status is reached from the initial one`() {
        RecordKindCatalogue().lifecycles(payroll = true, books = true, corporate = true).forEach { life ->
            val seen = mutableSetOf(life.initialStatus)
            do {
                val grew = seen.addAll(life.transitions.filter { move -> move.from.any { it in seen } }.map { it.to })
            } while (grew)
            withClue(life.type) { seen shouldContainExactlyInAnyOrder life.statuses.map { it.key } }
        }
    }
}
