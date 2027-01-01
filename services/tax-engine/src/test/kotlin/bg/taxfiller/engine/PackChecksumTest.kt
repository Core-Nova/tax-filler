package bg.taxfiller.engine

import bg.taxfiller.engine.rules.PackChecksum
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePack
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldMatch
import org.junit.jupiter.api.Test

class PackChecksumTest {
    private val files =
        listOf(
            "questions.yaml" to "version: '1'".toByteArray(),
            "form.yaml" to "rows: []".toByteArray(),
        )

    @Test
    fun `the checksum is 64 lower case hex characters`() {
        PackChecksum.of(files) shouldMatch Regex("[0-9a-f]{64}")
    }

    @Test
    fun `the order of the files does not change the checksum`() {
        PackChecksum.of(files.reversed()) shouldBe PackChecksum.of(files)
    }

    @Test
    fun `a changed byte in one file changes the checksum`() {
        val changed = listOf("questions.yaml" to "version: '2'".toByteArray(), files[1])
        PackChecksum.of(changed) shouldNotBe PackChecksum.of(files)
    }

    @Test
    fun `a renamed file changes the checksum even with the same bytes`() {
        val renamed = listOf("questions-old.yaml" to files[0].second, files[1])
        PackChecksum.of(renamed) shouldNotBe PackChecksum.of(files)
    }

    @Test
    fun `an added file changes the checksum`() {
        PackChecksum.of(files + ("messages.yaml" to byteArrayOf(1))) shouldNotBe PackChecksum.of(files)
    }

    @Test
    fun `the checksum of the shipped 2026 pack is stable and covers every pack file`() {
        val expected =
            listOf(
                // TX23: advance tax of a person; TX13: company tax of a year
                "advance-tax.yaml",
                "corporate-adjustments.yaml",
                "corporate-advances.yaml",
                "corporate-assets.yaml",
                "corporate-expense-tax.yaml",
                "corporate-findings.yaml",
                "corporate-size.yaml",
                "corporate-withholding.yaml",
                "corporate.yaml",
                "deadlines.yaml",
                // CY10: the details schema
                "details.yaml",
                "documents.yaml",
                "form.yaml",
                // TX02: the days off
                "holidays.yaml",
                "messages.yaml",
                // TX03: what one person files and pays
                "obligations.yaml",
                "pack.yaml",
                "parameters.yaml",
                // AF60: the payment details
                "payment.yaml",
                // TX11: payroll of a month
                "payroll-calendar.yaml",
                "payroll-codes.yaml",
                "payroll-declarations.yaml",
                "payroll-findings.yaml",
                "payroll-tables.yaml",
                "payroll.yaml",
                "questions.yaml",
                // CY13: the scanner templates are pack files in a subfolder
                "templates/bank_statement/standard.yaml",
                "templates/broker_dividend_report/english.yaml",
                "templates/broker_statement/annual_summary.yaml",
                "templates/cash_payment_order/standard.yaml",
                "templates/cash_receipt_order/standard.yaml",
                "templates/cash_register_daily_report/strip.yaml",
                "templates/civil_contract/standard.yaml",
                "templates/cmr/standard.yaml",
                "templates/company_status_certificate/standard.yaml",
                "templates/constants.yaml",
                "templates/credit_note/standard.yaml",
                "templates/customs_import_declaration/standard.yaml",
                "templates/debit_note/standard.yaml",
                "templates/declaration_receipt_protocol/standard.yaml",
                "templates/employment_amendment/standard.yaml",
                "templates/employment_contract/standard.yaml",
                "templates/fiscal_receipt/strip.yaml",
                "templates/foreign_invoice/english.yaml",
                "templates/foreign_wage_certificate/german.yaml",
                "templates/invoice/mixed_rates.yaml",
                "templates/invoice/no_vat.yaml",
                "templates/invoice/standard.yaml",
                "templates/lease_schedule/standard.yaml",
                "templates/loan_schedule/standard.yaml",
                "templates/local_tax_notice/standard.yaml",
                "templates/mortgage_bank_certificate/standard.yaml",
                "templates/nra_document_request/standard.yaml",
                "templates/nra_income_statement/standard.yaml",
                "templates/nra_mismatch_notice/standard.yaml",
                "templates/nra_obligations_statement/standard.yaml",
                "templates/owner_decision/standard.yaml",
                "templates/payment_order/budget.yaml",
                "templates/payment_order/transfer.yaml",
                "templates/payroll/standard.yaml",
                "templates/penalty_act/standard.yaml",
                "templates/property_valuation_certificate/standard.yaml",
                "templates/rental_contract/standard.yaml",
                "templates/sb_45_1/generic.example.yaml",
                "templates/sb_45_1/label_value.yaml",
                "templates/sb_45_1/stacked_table.yaml",
                "templates/sb_45_5/standard.yaml",
                "templates/sick_note/standard.yaml",
                "templates/smetka_izplateni_sumi/standard.yaml",
                "templates/telk_decision/standard.yaml",
                "templates/termination_order/standard.yaml",
                "templates/trial_balance/standard.yaml",
                "templates/utility_bill/standard.yaml",
                "templates/vat_protocol/standard.yaml",
                "templates/vat_registration_act/standard.yaml",
                // TX10: VAT of a month
                "vat-files.yaml",
                "vat-findings.yaml",
                "vat-ledgers.yaml",
                "vat-postings.yaml",
                "vat-return.yaml",
                "vat.yaml",
            ).map { name ->
                name to
                    checkNotNull(javaClass.getResourceAsStream("/rulepacks/BG/2026/$name")) { "missing $name" }
                        .use { it.readBytes() }
            }
        PackChecksum.of(PackPaths.of(2026)) shouldBe PackChecksum.of(expected)
        PackChecksum.of(PackPaths.of(2026)) shouldBe PackChecksum.of(PackPaths.of(2026))
    }

    @Test
    fun `the checksum of the shipped 2025 pack covers every pack file, the details schema too (CY11)`() {
        val expected =
            listOf(
                "deadlines.yaml",
                "details.yaml",
                "documents.yaml",
                "form.yaml",
                "messages.yaml",
                "pack.yaml",
                "parameters.yaml",
                "questions.yaml",
            ).map { name ->
                name to
                    checkNotNull(javaClass.getResourceAsStream("/rulepacks/BG/2025/$name")) { "missing $name" }
                        .use { it.readBytes() }
            }
        PackChecksum.of(PackPaths.of(2025)) shouldBe PackChecksum.of(expected)
    }

    @Test
    fun `history snapshots and the changelog are not part of the checksum`() {
        PackChecksum.isPackFile("questions.yaml") shouldBe true
        PackChecksum.isPackFile("templates/sb_45_1/label_value.yaml") shouldBe true
        PackChecksum.isPackFile("history/2026.0.12/questions.yaml") shouldBe false
        PackChecksum.isPackFile("history/manifest.json") shouldBe false
        PackChecksum.isPackFile("CHANGELOG.md") shouldBe false
    }

    @Test
    fun `the released snapshot of the current version carries the checksum the engine reports (PV17)`() {
        val current = RulePack.load(PackPaths.of(2026))
        val manifest =
            checkNotNull(javaClass.getResourceAsStream("/rulepacks/BG/2026/history/manifest.json")) { "missing history manifest" }
                .use { ObjectMapper().readTree(it) }
        // a version is released before its season opens; until then it is absent from the manifest, never different
        manifest["versions"][current.version]?.asText()?.let { PackChecksum.of(PackPaths.of(2026)) shouldBe it }
    }

    @Test
    fun `moving the pack under its country kept every released checksum (CY02)`() {
        val manifest =
            checkNotNull(javaClass.getResourceAsStream("/rulepacks/BG/2026/history/manifest.json")) { "missing history manifest" }
                .use { ObjectMapper().readTree(it) }
        manifest["versions"].properties().asSequence().toList().forEach { (version, recorded) ->
            val prefix = "rulepacks/BG/2026/history/$version/"
            val files =
                org.springframework.core.io.support
                    .PathMatchingResourcePatternResolver()
                    .getResources("classpath:$prefix**/*.yaml")
                    .map { res -> res.url.toString().substringAfter(prefix) to res.inputStream.use { it.readBytes() } }
            PackChecksum.of(files) shouldBe recorded.asText()
        }
    }
}
