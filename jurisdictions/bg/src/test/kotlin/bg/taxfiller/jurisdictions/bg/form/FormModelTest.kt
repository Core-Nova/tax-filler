package bg.taxfiller.jurisdictions.bg.form

import bg.taxfiller.jurisdictions.bg.TestPacks
import bg.taxfiller.jurisdictions.bg.y2026.ReliefRules2026
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

class FormModelTest {
    private fun model(rows: String): String =
        listOf(
            "formVersion: t",
            "taxYear: 2026",
            "parts:",
            "  - id: IV",
            "    title: { bg: 'б', en: 'e' }",
            "    rows:",
            rows,
            "appendices: []",
        ).joinToString("\n")

    private fun row(
        code: String,
        from: String,
        extra: String = "",
    ) = "      - { code: '$code', label: { bg: 'б', en: 'e' }, from: '$from'$extra }"

    private fun load(rows: String) = FormModel.parse(model(rows))

    @Test
    fun `the 2026 form model loads and every path reads on the prototype`() {
        val model = FormModel.load(TestPacks.file(FormModel.FILE), 2026)
        model.taxYear shouldBe 2026
        model.parts.map { it.id } shouldBe listOf("I", "II", "III", "IV", "V")
        model.appendices.map { it.id } shouldBe listOf("1", "3", "4", "5", "6", "8", "10")
        model.attachments.map { it.id to it.partIIIRow } shouldBe listOf("2004" to "14.1", "2005" to "15", "2006" to "16")
        model.attachments
            .single { it.id == "2004" }
            .rows
            .all { it.code.startsWith("att2004.") } shouldBe true
        model.appendices
            .single { it.id == "3" }
            .rows
            .none { it.code.contains("equalisation") } shouldBe true
        model.parts
            .single { it.id == "I" }
            .external
            .map { it.formRow } shouldBe listOf("9", "10")
        model.parts.single { it.id == "III" }.derived shouldBe "appendices"
    }

    @Test
    fun `Parts I, II and V have no rows and Part VI does not exist`() {
        val model = FormModel.load(TestPacks.file(FormModel.FILE), 2026)
        listOf("I", "II", "III", "V").forEach { id -> model.parts.single { it.id == id }.rows shouldBe emptyList() }
        model.parts
            .single { it.id == "II" }
            .title.en shouldContain "proxy"
        model.parts
            .single { it.id == "V" }
            .title.en shouldContain "cross-border"
        model.allRows().filter { it.code.startsWith("main.") }.all { it.code.startsWith("main.IV.") } shouldBe true
        model.appendices.single { it.id == "8" }.rows shouldBe emptyList()
        model.appendices.single { it.id == "10" }.provisional shouldBe false
    }

    @Test
    fun `Part IV has the rows 1 to 12 of the official form in order, 12_1 to 12_4 are filled outside the engine`() {
        val part = FormModel.load(TestPacks.file(FormModel.FILE), 2026).parts.single { it.id == "IV" }
        part.rows.map { it.formRow } shouldBe listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12")
        part.external.map { it.formRow } shouldBe listOf("12.1", "12.2", "12.3", "12.4")
        part.rows.filter { it.round != null }.map { it.formRow } shouldBe listOf("11", "12")
        part.rows.none { it.code.contains("relief.") } shouldBe true
    }

    private fun withAttachment(
        id: String = "2005",
        row: String = "15",
        path: String = "reliefs[key=children].inReturn",
        appendixId: String? = null,
    ): FormModel {
        val appendix = if (appendixId == null) "appendices: []" else "appendices:\n  - { id: '$appendixId', title: { bg: 'б', en: 'e' } }"
        return FormModel.parse(
            listOf(
                "formVersion: t",
                "taxYear: 2026",
                "parts: []",
                appendix,
                "attachments:",
                "  - { id: '$id', partIIIRow: '$row', title: { bg: 'б', en: 'e' }, attachedWhen: '$path' }",
            ).joinToString("\n"),
        )
    }

    @Test
    fun `an attachment needs a path to amounts, a Part III row and an id of its own`() {
        withAttachment().attachments.single().id shouldBe "2005"
        shouldThrow<IllegalArgumentException> { withAttachment(path = "tax.rate") }
        shouldThrow<IllegalArgumentException> { withAttachment(path = "nothing.here") }
        shouldThrow<IllegalArgumentException> { withAttachment(row = "") }
        shouldThrow<IllegalArgumentException> { withAttachment(id = "7", appendixId = "7") }
    }

    @Test
    fun `an unknown round, or one on a repeated row, is refused`() {
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "tax.result", ", round: nearest")) }
        shouldThrow<IllegalArgumentException> {
            load(row("main.IV.x[]", "taxable", ", repeat: 'incomes[category=RENT]', round: whole_down"))
        }
        load(row("main.IV.x", "tax.result", ", round: whole_down")).allRows().single().round shouldBe "whole_down"
    }

    @Test
    fun `an external row shares the code space of the rows`() {
        val yaml =
            """
            formVersion: t
            taxYear: 2026
            parts:
              - id: IV
                title: { bg: 'б', en: 'e' }
                rows:
                  - { code: main.IV.a, label: { bg: 'б', en: 'e' }, from: taxableBase }
                external:
                  - { code: main.IV.a, formRow: '12.1', label: { bg: 'б', en: 'e' } }
            appendices: []
            """.trimIndent()
        shouldThrow<IllegalArgumentException> { FormModel.parse(yaml) }
    }

    @Test
    fun `an unknown path fails the load with the row and the path`() {
        val e = shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "tax.nothing")) }
        e.message shouldContain "tax.nothing"
    }

    @Test
    fun `an unknown filter field fails the load`() {
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "reliefs[colour=a].allowed")) }
    }

    @Test
    fun `a category outside the closed set fails the load`() {
        val e = shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "incomes[category=SALES].taxable", ", total: true")) }
        e.message shouldContain "SALES"
    }

    @Test
    fun `a path that does not reach an amount fails the load`() {
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "tax.rate")) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "tax")) }
    }

    @Test
    fun `a path through the whole list needs total`() {
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "incomes[].taxable")) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "taxableBase", ", total: true")) }
        load(row("main.IV.x", "incomes[].taxable", ", total: true")).allRows().size shouldBe 1
    }

    @Test
    fun `repeat rows and their codes must agree`() {
        val repeat = ", repeat: 'incomes[category=RENT]'"
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "taxable", repeat)) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x[]", "taxableBase")) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x[]", "taxable", ", repeat: 'tax.due'")) }
        load(row("main.IV.x[]", "taxable", repeat)).allRows().size shouldBe 1
    }

    @Test
    fun `duplicate codes, unknown properties and unknown signs are refused`() {
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "taxableBase") + "\n" + row("main.IV.x", "totalBase")) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "taxableBase", ", frm: 1")) }
        shouldThrow<IllegalArgumentException> { load(row("main.IV.x", "tax.result", ", sign: both")) }
    }

    @Test
    fun `the relief keys the 2026 form reads are real relief keys`() {
        val known = ReliefRules2026.all().map { it.key }
        val paths =
            FormModel
                .load(TestPacks.file(FormModel.FILE), 2026)
                .allRows()
                .flatMap { listOfNotNull(it.from, it.repeat) }
                .map { FormPath.parse(it) }
        val used =
            paths
                .flatMap { it.filters }
                .filter { it.field == "key" }
                .map { it.value }
                .toSet()
        used.forEach { known shouldContain it }
        used shouldContainAll listOf("children", "working_capacity", "donations")
    }

    @Test
    fun `of the main form only Part IV rows carry a number of the official form`() {
        val model = FormModel.load(TestPacks.file(FormModel.FILE), 2026)
        model.parts.flatMap { it.rows }.all { (it.formRow != null) == it.code.startsWith("main.IV.") } shouldBe true
    }

    @Test
    fun `appendix rows carry part and row of the 2025 editions, only in appendices 1, 3 and 10`() {
        val model = FormModel.load(TestPacks.file(FormModel.FILE), 2026)
        val numbered = model.appendices.flatMap { a -> a.rows.filter { it.formRow != null }.map { a.id to it } }
        numbered.map { it.first }.toSet() shouldBe setOf("1", "3", "10")
        numbered.all { (_, row) -> Regex("^[IVX]+\\.\\d+(\\.\\d+)?$").matches(row.formRow!!) } shouldBe true
        val byCode = model.appendices.flatMap { it.rows }.associate { it.code to it.formRow }
        // Appendix 1 (образец 2011): Part II row 7 is the base that feeds Part IV row 1; Part III row 1 the tax withheld
        byCode["app1.total.base"] shouldBe "II.7"
        byCode["app1.total.tax_withheld"] shouldBe "III.1"
        // Appendix 3 (образец 2031): payers in Part I, Part II rows 6 to 10 (the 2017 edition had 7 to 11)
        byCode["app3.I.payer304[].amount"] shouldBe "I.1"
        byCode["app3.I.other307"] shouldBe "I.3"
        byCode["app3.total.income_before_contributions"] shouldBe "II.6"
        byCode["app3.contributions.advance_or_withheld"] shouldBe "II.7"
        byCode["app3.contributions.final"] shouldBe "II.8"
        byCode["app3.total.taxable"] shouldBe "II.10"
        byCode["app3.total.tax_withheld"] shouldBe "III.1"
        // Appendix 10 (образец 2010): VIII home repair, IX the totals (row 11 to Part IV row 2), X cashless (no amount)
        byCode["app10.home_repair.allowed"] shouldBe "VIII.9"
        byCode["app10.VIII.document[].amount"] shouldBe "VIII.6.5"
        byCode["app10.mortgage_interest.allowed"] shouldBe "V.8"
        byCode["app10.total.allowed"] shouldBe "IX.11"
        // Parts VI and VII (DX21): row 4 / row 3 used by the other parent, row 5 / row 4 the relief declared; Part IX rows 7
        // and 8, column 4, what reduced the base; the remainder for the other parent is no row of the form
        byCode["app10.children.used_by_other"] shouldBe "VI.4"
        byCode["app10.children.claimed"] shouldBe "VI.5"
        byCode["app10.children.allowed"] shouldBe "IX.7"
        byCode["app10.children_disabled.used_by_other"] shouldBe "VII.3"
        byCode["app10.children_disabled.claimed"] shouldBe "VII.4"
        byCode["app10.children_disabled.allowed"] shouldBe "IX.8"
        byCode["app10.children.remainder"] shouldBe null
        byCode["app10.cashless.credit"] shouldBe null
        // rows per employer or per document that are not one official row have none
        byCode["app1.employer[].base"] shouldBe null
        byCode["app10.V.certificate[].interest"] shouldBe null
    }
}
