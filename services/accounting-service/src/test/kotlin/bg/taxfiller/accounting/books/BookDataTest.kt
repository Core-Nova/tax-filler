package bg.taxfiller.accounting.books

import bg.taxfiller.accounting.config.BookData
import bg.taxfiller.accounting.model.BgEn
import bg.taxfiller.accounting.model.books.EntrySources
import bg.taxfiller.accounting.model.books.LedgerRoles
import bg.taxfiller.accounting.service.books.BookChecks
import bg.taxfiller.accounting.service.books.BookRules
import bg.taxfiller.accounting.service.books.PartialCredit
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.io.File

/** The data files of the books agree with each other and with the code that reads them. */
class BookDataTest {
    private val json: ObjectMapper = jacksonObjectMapper()
    private val data = BookData.of("BG", json)

    @Test
    fun `account numbers are unique and valid, and every account waits for confirmation`() {
        val codes = data.accounts.map { it.code }
        codes.distinct().size shouldBe codes.size
        codes.filterNot { BookRules.CODE.matches(it) }.shouldBeEmpty()
        data.accounts.all { it.verify } shouldBe true
        listOf("cash", "bank", "receivable", "payable", "result").forEach { role ->
            withClue(role) { data.accounts.filter { it.role?.key == role }.shouldNotBeEmpty() }
        }
    }

    @Test
    fun `every rule names accounts of the chart and says that nobody confirmed it`() {
        val codes = data.accounts.map { it.code }
        data.rules.rules.forEach { rule ->
            withClue(rule.key) {
                rule.verify shouldBe true
                (rule.source in EntrySources.ALL - EntrySources.TYPED) shouldBe true
                codes shouldContainAll rule.lines.mapNotNull { it.account }
                rule.lines
                    .map { it.key }
                    .distinct()
                    .size shouldBe rule.lines.size
            }
        }
        val usual = data.rules.rules.filter { !it.optional }
        usual.map { it.source to it.selector }.distinct().size shouldBe usual.size
    }

    @Test
    fun `every column of a ledger has one role and every role is posted by the rule`() {
        val roles = data.rules.rolesIn(2026)!!
        data.rules.rolesIn(2025) shouldBe null
        listOf("vat_sale" to roles.sales, "vat_purchase" to roles.purchases).forEach { (key, columns) ->
            columns.values
                .flatten()
                .let { it.distinct().size shouldBe it.size }
            val posted =
                data.rules
                    .rule(key)!!
                    .lines
                    .flatMap { it.amounts }
                    .toSet()
            // partial credit reaches the rule as its two parts
            val parts = if (PartialCredit.ROLE in columns) PartialCredit.PARTS else emptySet()
            posted shouldBe columns.keys - LedgerRoles.SILENT - PartialCredit.ROLE + parts
        }
    }

    @Test
    fun `every code the service says has a Bulgarian and an English text`() {
        val texts = data.texts
        val all = listOf(texts.reasons, texts.skipped, texts.matching, texts.checklist, texts.notChecked).flatMap { it.entries }
        all.filter { (_, text) -> blank(text) }.map { it.key }.shouldBeEmpty()
        texts.checklist.keys shouldContainAll BookChecks.CONFIRMED_BY_PERSON
        val source =
            File(
                "src/main/kotlin/bg/taxfiller/accounting/service/books",
            ).listFiles().orEmpty().joinToString("\n") { it.readText() }
        texts.skipped.keys shouldContainAll codes(source, "Proposed.skip\\([^\"\n]*\"(\\w+)\"")
        texts.skipped.keys shouldContainAll codes(source, "problem = \"(\\w+)\"")
        // `in_use` is the code of a refusal, not of an explanation
        (texts.reasons.keys + texts.notChecked.keys) shouldContainAll codes(source, "\"(\\w+)\".takeIf") - "in_use"
        texts.checklist.keys shouldContainAll codes(source, "ChecklistItem\\(\"(\\w+)\"")
        texts.matching.keys shouldContainAll codes(source, "(?:EQUAL|PART) to \"(\\w+)\"") + codes(source, "Triple\\(.*\"(\\w+)\"\\)")
        texts.skipped.keys shouldContainAll codes(source, "-> \"(\\w+)\"").filter { it !in BANDS }
    }

    private fun codes(
        source: String,
        pattern: String,
    ): Set<String> = Regex(pattern).findAll(source).map { it.groupValues[1] }.toSet()

    private fun blank(text: BgEn) = text.bg.isBlank() || text.en.isBlank()

    private companion object {
        val BANDS = setOf("not_due", "to_30", "to_60", "to_90", "to_365", "over_365")
    }
}
